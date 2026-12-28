import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect, test } from 'vitest';
import { environmentProblem } from '../1097/helpers.ts';
import { blocked, buildDebug, layOut, mergeBase } from './base-build.ts';

const ID = '#3503.5f4bd902';
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CHANGE = join(REPO, 'target/debug/deep-hook');
const MIB = 1024 * 1024;
const REQUEST_BYTES = 8 * MIB;
const ROUNDS = 5;
const TOLERANCE = 0.1;
const MINUTE = 60_000;

const made: string[] = [];
afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});
function temp(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dh3503-')));
  made.push(dir);
  return dir;
}

interface Reading { idle: number; peak: number }

function serverEnv(home: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!key.startsWith('DEEP_')) env[key] = value;
  env.HOME = home;
  return env;
}

function residentBytes(pid: number): number {
  const kib = Number(execFileSync('ps', ['-o', 'rss=', '-p', String(pid)], { encoding: 'utf8' }).trim());
  return Number.isFinite(kib) && kib > 0 ? kib * 1024 : blocked(`ps gave no resident size for PID ${pid}`);
}

function childOf(parent: number): number {
  const rows = execFileSync('ps', ['-A', '-o', 'pid=,ppid='], { encoding: 'utf8' }).trim().split('\n').map((row) => row.trim().split(/\s+/).map(Number));
  const found = rows.find(([, ppid]) => ppid === parent)?.[0];
  return found ?? blocked(`no process under /usr/bin/time (PID ${parent}) to read`);
}

async function reading(bin: string, side: string): Promise<Reading> {
  const home = join(temp(), 'h');
  mkdirSync(home);
  const child = spawn('/usr/bin/time', ['-l', bin, 'mcp', 'actions'], { cwd: home, env: serverEnv(home), stdio: ['pipe', 'pipe', 'pipe'] });
  const replies = new Map<number, Record<string, unknown>>();
  let pending = '';
  let stderr = '';
  let ended: number | null | undefined;
  const listeners = new Set<() => void>();
  const changed = () => { for (const listener of listeners) listener(); };
  child.stdout!.setEncoding('utf8').on('data', (chunk: string) => {
    pending += chunk;
    for (let at = pending.indexOf('\n'); at >= 0; at = pending.indexOf('\n')) {
      const line = pending.slice(0, at);
      pending = pending.slice(at + 1);
      try {
        const message = JSON.parse(line) as Record<string, unknown>;
        if (typeof message.id === 'number') replies.set(message.id, message);
      } catch {
        continue;
      }
    }
    changed();
  });
  child.stderr!.setEncoding('utf8').on('data', (chunk: string) => { stderr += chunk; });
  child.on('close', (code) => { ended = code; changed(); });
  child.stdin!.on('error', () => undefined);
  const until = <T>(get: () => T | undefined, ms: number, what: string): Promise<T> => new Promise((resolve, reject) => {
    const check = () => {
      const got = get();
      if (got !== undefined) finish(() => resolve(got));
      else if (ended !== undefined) finish(() => reject(Error(`${side}'s deep-hook mcp actions ended (${ended}) before ${what}: ${stderr.slice(-800)}`)));
    };
    const timer = setTimeout(() => finish(() => reject(Error(`${side}'s deep-hook mcp actions gave no ${what} within ${ms} ms: ${stderr.slice(-800)}`))), ms); // deadline: a server that never answers turns into a failure naming the step and its stderr
    const finish = (then: () => void) => { clearTimeout(timer); listeners.delete(check); then(); };
    listeners.add(check);
    check();
  });
  const send = (message: unknown) => child.stdin!.write(`${JSON.stringify(message)}\n`);
  try {
    send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-3503', version: '0' } } });
    await until(() => replies.get(1), 30_000, 'reply to initialize'); // deadline: a debug server's first answer, with room for a loaded machine
    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const listed = await until(() => replies.get(2), 30_000, 'reply to tools/list'); // deadline: as initialize's
    if (!listed.result) throw Error(`${side}'s tools/list was not answered with a result: ${JSON.stringify(listed).slice(0, 400)}`);
    const server = childOf(child.pid!);
    const samples = [0, 1, 2, 3, 4].map(() => residentBytes(server)).sort((a, b) => a - b);
    const idle = samples[2]!;
    const head = '{"jsonrpc":"2.0","id":3,"method":"ping","params":{"pad":"';
    const tail = '"}}';
    child.stdin!.write(`${head}${'a'.repeat(REQUEST_BYTES - head.length - tail.length)}${tail}\n`);
    const answer = await until(() => replies.get(3), 2 * MINUTE, `reply to the ${REQUEST_BYTES}-byte request`); // deadline: an 8 MiB line read and answered, with room for a loaded machine
    if (!('result' in answer) && !('error' in answer)) throw Error(`${side}'s answer to the ${REQUEST_BYTES}-byte request is neither a result nor an error: ${JSON.stringify(answer).slice(0, 400)}`);
    child.stdin!.end();
    await until(() => (ended !== undefined ? true : undefined), MINUTE, 'exit after its stdin closed'); // deadline: a server that doesn't end at end of input fails, naming it
    const peak = /(\d+)\s+maximum resident set size/.exec(stderr)?.[1];
    return { idle, peak: peak ? Number(peak) : blocked(`/usr/bin/time -l printed no maximum resident set size for ${side}: ${stderr.slice(-800)}`) };
  } finally {
    if (ended === undefined && child.pid) child.kill('SIGKILL');
  }
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
};
const spread = (values: number[]) => (Math.max(...values) - Math.min(...values)) / Math.min(...values);
const mb = (bytes: number) => `${(bytes / 1e6).toFixed(2)} MB`;

interface Judged { limit: number; fail: string | null; unsure: string | null }

function judge(name: string, change: number[], base: number[]): Judged {
  const limit = median(base) * (1 + TOLERANCE);
  const text = `${name}: the change's median ${mb(median(change))} against the merge base's ${mb(median(base))}, limit ${mb(limit)} (change ${change.map(mb).join(', ')}; merge base ${base.map(mb).join(', ')})`;
  if (spread(change) <= TOLERANCE && spread(base) <= TOLERANCE) return { limit, fail: median(change) > limit ? text : null, unsure: null };
  if (Math.min(...change) > Math.max(...base) * (1 + TOLERANCE)) return { limit, fail: `${text}; every reading of the change is above every reading of the merge base by more than ${TOLERANCE * 100}%`, unsure: null };
  return { limit, fail: null, unsure: `${text}; one binary's readings spread by ${(Math.max(spread(change), spread(base)) * 100).toFixed(1)}%, past the ${TOLERANCE * 100}% tolerance` };
}

test(
  `${ID} deep-hook mcp actions' idle footprint and its peak for an 8 MiB request are no higher than the merge base's, on a fit reference Mac`,
  async (ctx) => {
    if (!existsSync(CHANGE)) blocked(`no change binary at ${CHANGE}; build it with cargo build -p deep-hook`);
    if (process.platform !== 'darwin') {
      console.log(`${ID} reading: none taken; /usr/bin/time -l and the reference Macs are macOS`);
      ctx.skip(`INCONCLUSIVE: the budget counts only on a reference Mac, and this is ${process.platform}`);
    }
    const rev = mergeBase(REPO);
    const dir = temp();
    const src = join(dir, 'src');
    const taken = layOut(REPO, rev, src);
    console.log(`${ID} merge base ${rev}, built from: ${taken.join(', ')}`);
    const base = await buildDebug(src, join(dir, 'target'), 14 * MINUTE); // deadline: a debug build of deep-hook from nothing, with room for a loaded machine
    const sides = { change: [] as Reading[], base: [] as Reading[] };
    for (let round = 0; round < ROUNDS; round++) {
      const order = round % 2 ? (['base', 'change'] as const) : (['change', 'base'] as const);
      for (const side of order) sides[side].push(await reading(side === 'change' ? CHANGE : base, side === 'change' ? 'the change' : 'the merge base'));
    }
    const idle = judge('idle footprint after initialize and tools/list', sides.change.map((r) => r.idle), sides.base.map((r) => r.idle));
    const peak = judge(`peak for a ${REQUEST_BYTES}-byte request`, sides.change.map((r) => r.peak), sides.base.map((r) => r.peak));
    for (let round = 0; round < ROUNDS; round++) {
      const c = sides.change[round]!;
      const b = sides.base[round]!;
      console.log(`${ID} reading: round ${round + 1}: idle change ${mb(c.idle)}, merge base ${mb(b.idle)}, limit ${mb(idle.limit)}; peak change ${mb(c.peak)}, merge base ${mb(b.peak)}, limit ${mb(peak.limit)}`);
    }
    const problem = environmentProblem();
    if (problem) {
      ctx.skip(`INCONCLUSIVE: these memory readings count only on a fit reference Mac (${problem})`);
    }
    const failures = [idle.fail, peak.fail].filter((f): f is string => f !== null);
    expect(failures, `${ID}: deep-hook mcp actions holds more than the merge base ${rev}`).toEqual([]);
    const unsure = [idle.unsure, peak.unsure].filter((u): u is string => u !== null);
    if (unsure.length) ctx.skip(`INCONCLUSIVE: ${unsure.join(' | ')}`);
  },
  19 * MINUTE, // deadline: the merge base's debug build (up to 14 minutes) and ten readings of a few seconds each
);
