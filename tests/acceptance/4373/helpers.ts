import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { checkout, sleep, type Flag } from '../37/helpers.ts';

const exec = promisify(execFile);
const FIXTURES = fileURLToPath(new URL('./fixtures/journeys/', import.meta.url));

export const journeyFile = (id: string): string => `.deepbuild/journeys/${id}.yaml`;

export function checkoutWithJourneys(ids: string[], flags: Flag[] = []): string {
  return checkout(flags, Object.fromEntries(ids.map((id) => [journeyFile(id), readFileSync(join(FIXTURES, `${id}.yaml`), 'utf8')])));
}

interface Proc { pid: number; ppid: number; rssKb: number; command: string }

async function processTable(): Promise<Proc[]> {
  const { stdout } = await exec('/bin/ps', ['-A', '-ww', '-o', 'pid=,ppid=,rss=,command='], { env: { ...process.env, LC_ALL: 'C' }, maxBuffer: 64 << 20 });
  return stdout.split('\n').flatMap((line) => {
    const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/.exec(line);
    return m ? [{ pid: Number(m[1]), ppid: Number(m[2]), rssKb: Number(m[3]), command: m[4]! }] : [];
  });
}

function descendantsOf(table: Proc[], root: number): Proc[] {
  const found: Proc[] = [];
  const walk = (pid: number): void => {
    for (const p of table) if (p.ppid === pid && !found.includes(p)) { found.push(p); walk(p.pid); }
  };
  walk(root);
  return found;
}

const executable = (p: Proc): string => p.command.split(' ')[0]!;
const isStack = (p: Proc): boolean => p.command.includes('server.mjs');
const isSampling = (p: Proc): boolean => ['ps', 'lsof'].includes(basename(executable(p)));
const isSupervisorTooling = (p: Proc): boolean => p.command.includes('packages/supervisor/dist/helper') || executable(p) === '/usr/bin/log' || executable(p) === '/usr/bin/sandbox-exec';
const isBrowser = (p: Proc): boolean => /chrom/i.test(p.command) && !isStack(p) && !isSampling(p);
const isNode = (p: Proc): boolean => basename(executable(p)) === 'node' || executable(p) === process.execPath;

async function listeningSockets(pids: number[]): Promise<string[]> {
  if (!pids.length) return [];
  const lines = (out: string): string[] => out.split('\n').filter((l) => l.startsWith('n'));
  try {
    const { stdout } = await exec('/usr/sbin/lsof', ['-nP', '-w', '-a', '-p', pids.join(','), '-iTCP', '-sTCP:LISTEN', '-F', 'pn'], { env: { ...process.env, LC_ALL: 'C' } });
    return lines(stdout);
  } catch (error) {
    return lines((error as { stdout?: string }).stdout ?? '');
  }
}

interface Seen {
  nodeDrivers: string[];
  browsers: string[];
  listening: string[];
  peakDriverMb: number;
}

export async function watchWhileRunning<T>(start: () => Promise<T>): Promise<{ result: T; seen: Seen }> {
  const before = new Set(descendantsOf(await processTable(), process.pid).map((p) => p.pid));
  let done = false;
  const work = start().finally(() => { done = true; });
  work.catch(() => undefined);
  const nodeDrivers = new Set<string>();
  const browsers = new Set<string>();
  const listening = new Set<string>();
  let peakDriverKb = 0;
  while (!done) {
    const started = descendantsOf(await processTable(), process.pid).filter((p) => !before.has(p.pid) && !isSampling(p));
    for (const p of started) if (isNode(p) && !isStack(p)) nodeDrivers.add(p.command);
    const browser = started.filter(isBrowser);
    for (const p of browser) browsers.add(p.command);
    if (browser.length) {
      for (const socket of await listeningSockets(browser.map((p) => p.pid))) listening.add(socket);
      const driverKb = started.filter((p) => !isBrowser(p) && !isStack(p) && !isSupervisorTooling(p)).reduce((kb, p) => kb + p.rssKb, 0);
      peakDriverKb = Math.max(peakDriverKb, driverKb);
    }
    await sleep(25);
  }
  return { result: await work, seen: { nodeDrivers: [...nodeDrivers], browsers: [...browsers], listening: [...listening], peakDriverMb: peakDriverKb / 1024 } };
}

export const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
