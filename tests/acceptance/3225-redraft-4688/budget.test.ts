import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { cpus, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, type TestContext } from 'vitest';
import { REPO, READS_PER_RUN, buildRelease, readOf, scenario } from './helpers.ts';

const ID = '#3225.ecf55c06';
const LIMIT_MS = 5;
const RUNS = 5;
// deadline: a cold release build of deep-show on a reference Mac
const BUILD_MS = 900_000;
// deadline: one deep-show run of forty readings of a thousand-item scene
const RUN_MS = 120_000;
// deadline: a warm-up and five runs, with the judge's fingerprint reads
const TEST_MS = 600_000;

const kernel = createRequire(import.meta.url)('node:os') as { loadavg: () => number[] };
const realLoadavg = kernel.loadavg;
const PINNED = 2 * cpus().length + 1;
kernel.loadavg = () => [PINNED, PINNED, PINNED];
syncBuiltinESMExports();

interface IdleMark { at: number; ticks: unknown }
interface Load { start: number; end: number }
interface Judged { status: string; reason?: string }
interface Benchmark {
  fingerprint(): { model?: unknown; macosBuild?: unknown };
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: Load[]; idle: (number | null)[] }): Judged;
}

const dir = mkdtempSync(join(tmpdir(), 'deep-3225-4688-'));
let built: { bin: string; error: string } | undefined;
beforeAll(() => {
  built = buildRelease(dir, BUILD_MS);
// deadline: the release build's own bound and a minute to copy the binary out
}, BUILD_MS + 60_000);
afterAll(() => {
  kernel.loadavg = realLoadavg;
  syncBuiltinESMExports();
  rmSync(dir, { recursive: true, force: true });
});

const coresShown = (idle: (number | null)[]): string => idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');

describe(`${ID} the scene.relations reading's budget, judged on each run's idle cores with the one-minute load pinned above the cores`, () => {
  it(`${ID} 64 relations over a 1,000-item scene read in under 5 ms on a release deep-show: five runs after a warm-up, judged by judgeLimit`, async (ctx: TestContext) => {
    expect(built?.error, `the release deep-show builds`).toBe('');
    const bin = built!.bin;
    const { fingerprint, idleMark, idleSince, judgeLimit } = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
    const evidence = mkdtempSync(join(dir, 'evidence-'));
    const input = `${JSON.stringify(scenario(evidence))}\n`;
    const once = (): { ms: number; idle: number | null; load: Load } => {
      const start = kernel.loadavg()[0]!;
      const mark = idleMark();
      const r = spawnSync(bin, ['run'], {
        cwd: REPO,
        input,
        encoding: 'utf8',
        maxBuffer: 1 << 30,
        // deadline: one run's bound, past which it is stopped
        timeout: RUN_MS,
        killSignal: 'SIGKILL',
      });
      const idle = idleSince(mark);
      const end = kernel.loadavg()[0]!;
      expect(r.error?.message ?? '', `deep-show run of ${READS_PER_RUN} readings finishes`).toBe('');
      const read = readOf(r.stdout ?? '', r.stderr ?? '', r.status);
      expect(read.failures, `each of the ${READS_PER_RUN} readings reads every relation:\n  ${read.failures.slice(0, 10).join('\n  ')}`).toEqual([]);
      return { ms: read.perReadingMs, idle, load: { start, end } };
    };
    once();
    const runs: number[] = [];
    const loads: Load[] = [];
    const idle: (number | null)[] = [];
    for (let k = 0; k < RUNS; k++) {
      const one = once();
      runs.push(one.ms);
      loads.push(one.load);
      idle.push(one.idle);
    }
    const machine = fingerprint();
    const verdict = judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
    const told = `${ID}: ms a reading of 64 relations over 1,000 items, mean of ${READS_PER_RUN} readings a run: ${runs.map((x) => x.toFixed(4)).join(', ')} against ${LIMIT_MS}; cores idle over each run ${coresShown(idle)}; one-minute load pinned at ${PINNED} on ${cpus().length} cores; ${String(machine.model)} macOS ${String(machine.macosBuild)}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
    console.log(told);
    expect(verdict.status, `FAIL ${told}`).not.toBe('FAIL');
    if (verdict.status === 'PASS') return;
    const fit = judgeLimit({ limit: 1, runs: runs.map(() => 0), fingerprint: machine, loads: runs.map(() => ({ start: 0, end: 0 })), idle });
    const allIdle = idle.every((c) => c !== null && c >= 1000);
    if (fit.status === 'PASS' && allIdle) {
      expect(verdict.status, `a fit reference Mac with a core or more idle over every run reads ${verdict.status}: the judge read the load. ${told}`).toBe('PASS');
    }
    ctx.skip(`INCONCLUSIVE ${fit.reason ?? `the five runs straddle the limit with a run's idle under one core`}: ${told}`);
  // deadline: the whole timed test, warm-up and five runs
  }, TEST_MS);
});
