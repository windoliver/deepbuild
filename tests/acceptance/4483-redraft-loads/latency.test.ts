import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AC1, HERE, REPO, TIMEOUT, WAIT_MINUTES, builtHelper, tilde } from './helpers.ts';

const OPEN_FILES_FIT = 15_000;

interface Reading { runs: number[]; idle: (number | null)[]; loads: { start: number; end: number }[]; counts: number[] }
interface Measured { fingerprint: unknown; openFiles: { before: number | null; after: number | null }; reads: Record<string, Reading>; bad: string | null }
interface Verdict { status: string; reason?: string }
interface Benchmark { judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: { start: number; end: number }[]; idle: (number | null)[] }): Verdict }

function measuredUnderTimedGrant(helper: string): Measured | string {
  const r = spawnSync(process.execPath, [join(REPO, 'scripts', 'throttle.mjs'), 'timed', '--wait', WAIT_MINUTES, '--', process.execPath, join(HERE, 'measure.mjs'), helper], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (/^INCONCLUSIVE no grant/m.test(r.stdout ?? '')) return `no timed grant within ${WAIT_MINUTES} minutes, so nothing was timed`;
  const last = (r.stdout ?? '').trim().split('\n').reverse().find((line) => line.startsWith('{'));
  expect(r.status === 0 && last !== undefined, tilde(`measure.mjs ran under a timed grant: ${(r.stderr ?? '').slice(-2000)}`)).toBe(true);
  return JSON.parse(last!) as Measured;
}

const limitOf = (read: string): number => (read === 'openUnder' && process.platform === 'darwin' ? 20 : 1);

describe(`${AC1} the six reads' p95 latency on the reference Mac`, () => {
  it(`${AC1}: process table, group members, group CPU, run token and memory pressure take under 1 ms p95, and open files under a folder under 20 ms p95 on macOS while this user's processes hold at most 15,000 open files`, async (ctx) => {
    const helper = builtHelper();
    const measured = measuredUnderTimedGrant(helper);
    if (typeof measured === 'string') return ctx.skip(`INCONCLUSIVE: ${measured}`);
    expect(measured.bad, 'every timed read answered OK').toBeNull();
    const { judgeLimit } = (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Benchmark;
    const openFiles = [measured.openFiles.before, measured.openFiles.after];
    const openFilesUnfit = process.platform === 'darwin' && openFiles.some((count) => count === null || count > OPEN_FILES_FIT)
      ? `this user's processes held ${openFiles.map((count) => count ?? 'unread').join(' then ')} open files, over ${OPEN_FILES_FIT}: machine state, like load`
      : null;
    const told = Object.entries(measured.reads).map(([read, { runs, idle, loads, counts }]) => {
      const verdict = judgeLimit({ limit: limitOf(read), runs, fingerprint: measured.fingerprint, loads, idle });
      const unfit = read === 'openUnder' ? openFilesUnfit : null;
      const status = unfit ? 'INCONCLUSIVE' : verdict.status;
      const reason = unfit ?? verdict.reason;
      return { read, status, said: `${read}: p95 per run ${runs.map((ms) => ms.toFixed(3)).join(', ')} ms over ${counts.join(', ')} asks against ${limitOf(read)} ms; idle cores ${JSON.stringify(idle)}; loads ${loads.map((l) => `${l.start.toFixed(1)}-${l.end.toFixed(1)}`).join(', ')}: ${status}${reason ? ` (${reason})` : ''}` };
    });
    const report = tilde(told.map(({ said }) => said).join('\n'));
    console.log(`#4483 ${report}`);
    expect(told.filter(({ status }) => status === 'FAIL').map(({ read }) => read), report).toEqual([]);
    if (told.some(({ status }) => status !== 'PASS')) ctx.skip(`INCONCLUSIVE: ${report}`);
  }, TIMEOUT);
});
