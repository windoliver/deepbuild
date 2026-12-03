import { rmSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { groupCpu, groupMembers, openUnder } from '../../../packages/supervisor/src/index.ts';
import { table, tokenOf } from '../../../packages/supervisor/src/procs.ts';
import { REPO, freshFolder, memoryPressureThroughTheQueue, startSleeper, stopSleepers } from '../4483/reads.ts';
import { C1 } from './helpers.ts';

afterAll(stopSleepers);

interface Load { start: number; end: number }
interface Judged { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason?: string }
interface Benchmark {
  fingerprint(): Record<string, unknown>;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[] }): Judged;
}
const benchmark = (): Promise<Benchmark> => import(join(REPO, 'scripts/benchmark.mjs')) as Promise<Benchmark>;

const LIMIT_MS = 1;
const OPEN_UNDER_LIMIT_MS = process.platform === 'darwin' ? 20 : 1;
const RUNS = 5;
const WARM = 3;
const SAMPLES = 40;
const RUN_CAP_MS = 2_000;
const SPACED_SAMPLES = 10;
const PAST_THE_HUBS_ONE_SECOND_KEEP_MS = 1_050;

const p95 = (values: readonly number[]): number => [...values].sort((a, b) => a - b)[Math.max(0, Math.ceil(values.length * 0.95) - 1)]!;

async function p95Runs(read: () => Promise<unknown>, apartMs: number): Promise<{ runs: number[]; loads: Load[]; samples: number[] }> {
  for (let i = 0; i < WARM; i++) await read();
  const runs: number[] = [];
  const loads: Load[] = [];
  const samples: number[] = [];
  for (let run = 0; run < RUNS; run++) {
    const start = loadavg()[0]!;
    const began = performance.now();
    const times: number[] = [];
    while (times.length < (apartMs ? SPACED_SAMPLES : SAMPLES) && (apartMs || times.length === 0 || performance.now() - began < RUN_CAP_MS)) {
      if (apartMs) await new Promise((done) => setTimeout(done, apartMs));
      const t = performance.now();
      await read();
      times.push(performance.now() - t);
    }
    loads.push({ start, end: loadavg()[0]! });
    runs.push(p95(times));
    samples.push(times.length);
  }
  return { runs, loads, samples };
}

async function judged(what: string, limit: number, read: () => Promise<unknown>, ctx: { skip: (note: string) => void }, apartMs = 0): Promise<void> {
  const { runs, loads, samples } = await p95Runs(read, apartMs);
  const { fingerprint, judgeLimit } = await benchmark();
  const machine = fingerprint();
  const result = judgeLimit({ limit, runs, fingerprint: machine, loads });
  const shown = `${result.status}: ${what} p95 (ms) of five runs ${runs.map((ms) => ms.toFixed(3)).join(', ')} over ${samples.join('/')} calls against ${limit} on ${process.platform}, one-minute load at each run's start and end ${loads.map((l) => `${l.start.toFixed(1)}/${l.end.toFixed(1)}`).join(', ')}, on ${String(machine.model)} ${String(machine.chip)}, power ${String(machine.power)}, Low Power Mode ${String(machine.lowPowerMode)}, thermal ${String(machine.thermalState)}, macOS ${String(machine.macosBuild)}${result.reason ? ` (${result.reason})` : ''}`;
  console.log(`${C1} ${shown}`);
  expect(result.status, shown).not.toBe('FAIL');
  expect(result.status, shown).not.toBe('BLOCKED');
  if (result.status !== 'PASS') ctx.skip(shown);
}

describe(`${C1} each of the six reads answers within 1 ms at p95, open-files-under-dir within 20 ms at p95 on macOS, on the reference Mac`, () => {
  it(`${C1} the process table of every process answers within 1 ms at p95 on macOS and Linux`, async (ctx) => {
    await judged('table()', LIMIT_MS, () => table(), ctx);
  }, 600_000);

  it(`${C1} group members answer within 1 ms at p95 on macOS and Linux`, async (ctx) => {
    const pid = await startSleeper();
    await judged('groupMembers(pgid)', LIMIT_MS, () => groupMembers(pid), ctx);
  }, 600_000);

  it(`${C1} group CPU answers within 1 ms at p95 on macOS and Linux`, async (ctx) => {
    const pid = await startSleeper();
    await judged('groupCpu(pgid)', LIMIT_MS, () => groupCpu(pid), ctx);
  }, 600_000);

  it(`${C1} open-files-under-dir answers within 20 ms at p95 on macOS and within 1 ms at p95 on Linux`, async (ctx) => {
    const dir = freshFolder();
    await startSleeper({ cwd: dir });
    ctx.onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
    await judged('openUnder(dir)', OPEN_UNDER_LIMIT_MS, () => openUnder(dir), ctx);
  }, 600_000);

  it(`${C1} the run-token read answers within 1 ms at p95 on macOS and Linux`, async (ctx) => {
    const pid = await startSleeper({ token: 'acceptance-4483-run-token' });
    await judged('tokenOf(pid)', LIMIT_MS, () => tokenOf(pid), ctx);
  }, 600_000);

  it(`${C1} memory pressure, as a deep lease's wait reads it afresh each time, answers within 1 ms at p95 on macOS and Linux`, async (ctx) => {
    await judged('HeavyQueue.wait (memory pressure)', LIMIT_MS, () => memoryPressureThroughTheQueue(), ctx, PAST_THE_HUBS_ONE_SECOND_KEEP_MS);
  }, 600_000);
});
