import { execFile, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { letters, MB, mb } from '../helpers.ts';

export const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
export const NODE = process.execPath;
const PROBE = fileURLToPath(new URL('../probe/', import.meta.url));
const REFRESH = join(PROBE, 'refresh.mjs');
const FIXTURE_2365 = join(REPO, 'tests/acceptance/2365/probe/fixture.mjs');
export const PLANTED_WHOLE = join(PROBE, 'planted-whole.mjs');
export const PLANTED_ONE_COMMIT = join(PROBE, 'planted-one-commit.mjs');
export const LONG = '3476a100-0000-4000-a000-000000000100';
export const LONG_SESSION = letters(LONG);
const LATER = '3476a100-0000-4000-a000-000000000200';
const FOLDER = '-tmp-dh2365-work-long-session';
export const transcriptPath = (home: string, id = LONG): string => join(home, '.claude', 'projects', FOLDER, `${id}.jsonl`);

export interface Meta { turns: number; lines: number; bytes: number; toolShare: number; longest: number; last: { uuid: string; text: string } }
export function fixture(cmd: 'write' | 'append', path: string, bytes: number): Meta {
  mkdirSync(dirname(path), { recursive: true });
  const r = spawnSync(NODE, [FIXTURE_2365, cmd, path, String(bytes)], { encoding: 'utf8', maxBuffer: 1 << 20, timeout: 1_800_000 });
  if (r.status !== 0) throw Error(`BLOCKED: #2365's fixture didn't ${cmd}: ${r.stderr}`);
  return JSON.parse(r.stdout.trim().split('\n').at(-1)!) as Meta;
}
export function writeLaterSession(home: string): void {
  const said = (k: number): string => JSON.stringify({
    parentUuid: k ? `o${k}` : null, isSidechain: false, type: 'user', message: { role: 'user', content: `oth${String(k + 1).padStart(6, '0')}end a later session's talk about the shop's checkout page` }, uuid: `o${k + 1}`,
    timestamp: new Date(Date.UTC(2026, 10, 2, 9, 0, k)).toISOString(), userType: 'external', entrypoint: 'cli', cwd: '/tmp/dh2365-work/long-session', sessionId: LATER, version: '2.1.304', gitBranch: 'main',
  });
  mkdirSync(dirname(transcriptPath(home, LATER)), { recursive: true });
  writeFileSync(transcriptPath(home, LATER), Array.from({ length: 5 }, (_, k) => `${said(k)}\n`).join(''));
}

export function needBuild(): void {
  const missing = ['adapters', 'asks', 'evidence', 'record', 'archive'].map((p) => join(REPO, 'packages', p, 'dist', 'index.js')).filter((p) => !existsSync(p));
  if (missing.length) throw Error(`BLOCKED: build the packages first (npm run build --workspaces): missing ${missing.join(', ')}`);
}

function probed<T>(home: string, now: number, rest: readonly string[]): T {
  const r = spawnSync(NODE, ['--expose-gc', REFRESH, home, String(now), ...rest], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 << 20, timeout: 3_600_000, env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: home, LC_ALL: 'C' } });
  const line = r.stdout.trim().split('\n').reverse().find((l) => l.includes('"at":"result"'));
  if (r.status !== 0 || !line) throw Error(`BLOCKED: the probe (${rest.join(' ')}) exited ${r.status}: ${r.stderr.slice(-2000)}`);
  return JSON.parse(line) as T;
}
export function pass(home: string, now: number): void {
  const r = probed<{ error: string | null }>(home, now, ['pass']);
  if (r.error) throw Error(`BLOCKED: the archive pass left a copy undone: ${r.error}`);
}
export function textSizes(home: string, now: number, session: string, out: string): number[] {
  probed<{ messages: number }>(home, now, ['sizes', session, out]);
  return JSON.parse(readFileSync(out, 'utf8')) as number[];
}
export interface CopyParts { evidence: string | null; parts: { sha: string; size: number | null }[]; bytes: number | null }
export const copyParts = (home: string, now: number, session: string): CopyParts => probed<CopyParts>(home, now, ['copy', session]);

export interface Refreshed {
  ms: number; maxGapMs: number; ticks: number; rssStart: number; peakRss: number; rise: number;
  read: { bytes: number; calls: number; largest: { how: string; sha: string; bytes: number }[] };
  sessions: { id: string; heldBefore: number; heldAfter: number; put: number; putAgain: number }[];
  steps: { rows: number; ms: number }[];
  appended: { heldAtAppend: number; heldAtCommit: number | null; whileRunning: boolean; error: string | null } | null;
  error: string | null;
  load: { start: number; end: number };
}
const ps = (pid: number): Promise<number> => new Promise((resolve) => {
  execFile('ps', ['-o', 'rss=', '-p', String(pid)], (err, out) => resolve(err ? 0 : Number(out.trim()) * 1024 || 0));
});
export async function refreshed(home: string, now: number, o: { plant?: string; watch?: string; append?: boolean } = {}): Promise<Refreshed> {
  const loadStart = loadavg()[0]!;
  const args = ['--expose-gc', REFRESH, home, String(now), 'refresh', ...(o.plant ? ['--plant', o.plant] : []), ...(o.watch ? ['--watch', o.watch] : []), ...(o.append ? ['--append'] : [])];
  const child = spawn(NODE, args, { cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: home, LC_ALL: 'C' } });
  let out = '';
  let err = '';
  let sampling = false;
  let outsideStart = 0;
  let outsidePeak = 0;
  let sampler: Promise<void> = Promise.resolve();
  child.stderr.on('data', (d: Buffer) => { err += d.toString('utf8'); });
  child.stdout.on('data', (d: Buffer) => {
    out += d.toString('utf8');
    if (!sampling && out.includes('"at":"start"') && !out.includes('"at":"end"')) {
      sampling = true;
      sampler = (async () => {
        while (sampling) {
          const rss = await ps(child.pid!);
          outsideStart ||= rss;
          outsidePeak = Math.max(outsidePeak, rss);
          await new Promise((r) => { setTimeout(r, 10); });
        }
      })();
    }
    if (out.includes('"at":"end"')) sampling = false;
  });
  const code = await new Promise<number | null>((resolve) => { child.on('close', resolve); });
  sampling = false;
  await sampler;
  const line = out.trim().split('\n').reverse().find((l) => l.includes('"at":"result"'));
  if (code !== 0 || !line) throw Error(`BLOCKED: the measured refresh exited ${code}: ${err.slice(-2000)}`);
  const r = JSON.parse(line) as Omit<Refreshed, 'load'>;
  const rise = Math.max(r.rise, outsidePeak - outsideStart);
  return { ...r, peakRss: r.rssStart + rise, rise, load: { start: loadStart, end: loadavg()[0]! } };
}
export const sessionIn = (r: Refreshed, session: string): Refreshed['sessions'][number] => {
  const found = r.sessions.find((s) => s.id === session);
  if (!found) throw Error(`BLOCKED: the ledger has no archived copy of session:${session}`);
  return found;
};

export function cloneHome(from: string, to: string): void {
  const r = spawnSync('cp', process.platform === 'darwin' ? ['-cR', from, to] : ['-R', from, to], { encoding: 'utf8' });
  if (r.status !== 0) throw Error(`BLOCKED: couldn't copy ${from}: ${r.stderr}`);
}

interface Judged { status: string; reason?: string; margin?: number }
async function judgeLimit(limit: number, runs: number[], loads: { start: number; end: number }[]): Promise<Judged> {
  const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as { fingerprint: () => unknown; judgeLimit: (o: unknown) => Judged };
  return bench.judgeLimit({ limit, runs, fingerprint: bench.fingerprint(), loads });
}
export async function judgeAll(limits: { name: string; limit: number; runs: number[]; shown: string[] }[], loads: { start: number; end: number }[]): Promise<void> {
  const failed: string[] = [];
  const open: string[] = [];
  for (const l of limits) {
    const j = await judgeLimit(l.limit, l.runs, loads);
    const said = `${l.name}: ${l.shown.join('; ')} → ${j.status}${j.reason ? ` (${j.reason})` : ''}`;
    console.log(said);
    if (j.status === 'FAIL') failed.push(said);
    else if (j.status !== 'PASS') open.push(said);
  }
  if (failed.length) expect.fail(`FAIL: ${[...failed, ...open].join(' | ')}`);
  if (open.length) expect.fail(`INCONCLUSIVE: ${open.join(' | ')}; this is not a pass`);
}
export const shownRun = (r: Refreshed): string => `${r.ms.toFixed(0)} ms, longest unserved stretch ${r.maxGapMs.toFixed(1)} ms, peak resident memory ${mb(r.peakRss)} from ${mb(r.rssStart)} (+${mb(r.rise)}), ${r.read.bytes} bytes read in ${r.read.calls} read(s)`;
export { MB, mb };
