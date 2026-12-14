import { availableParallelism, loadavg } from 'node:os';
import { join } from 'node:path';
import { beforeAll, expect, test } from 'vitest';
import { BUDGETS, REPO, bakeOf, inconclusive, releaseLogic, type JsonObject, type Variant } from './helpers.ts';

const WARM_UP = 60;
const TIMED = 600;
const ONE: Variant = { name: 'one_instance on 1 thread', form: 'one_instance', threads: 1, order: 'ascending' };
const WORKERS: Variant = { name: 'worker_buffers on 4 threads', form: 'worker_buffers', threads: 4, order: 'ascending' };
const REFERENCE_MACS = ['Mac15,7', 'Mac15,12', 'Mac17,10'];

interface Machine { model: string | null; chip: string | null; power: string | null; lowPowerMode: boolean | null; thermalState: string | null }
interface Spread { p50: number; p95: number }

beforeAll(() => { releaseLogic(); }, 90 * 60_000);

const percentile = (sorted: number[], p: number): number => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]!;
function spreadOf(reply: JsonObject, reading: string): Spread {
  const values = (reply['steps'] as JsonObject[])
    .filter((s) => (s['step'] as number) >= WARM_UP)
    .map((s) => ((s['items'] as JsonObject)['crowd'] as JsonObject)[reading] as number / 1e6)
    .sort((a, b) => a - b);
  expect(values.length, `${TIMED} timed steps hold ${reading}`).toBe(TIMED);
  return { p50: percentile(values, 0.5), p95: percentile(values, 0.95) };
}

test(`${BUDGETS} under the worker_buffers verdict a step of the 8,000-agent fixture on 4 threads takes at most half its one-instance wall time at p50 and p95, with under 0.2 ms of dirty-page sync a step`, async () => {
  const { fingerprint } = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as { fingerprint: () => Machine };
  const cores = availableParallelism();
  const start = loadavg()[0]!;
  const one = bakeOf(ONE, WARM_UP + TIMED, false);
  const workers = bakeOf(WORKERS, WARM_UP + TIMED, false);
  const end = loadavg()[0]!;
  const machine = fingerprint();
  const reading = {
    host: { ...machine, cores }, load_1m: { start, end },
    one_instance: { threads: 1, wall_ms: spreadOf(one, 'wall_ns') },
    worker_buffers: { threads: 4, wall_ms: spreadOf(workers, 'wall_ns'), sync_ms: spreadOf(workers, 'sync_ns') },
  };
  console.log(JSON.stringify(reading));
  const { one_instance: o, worker_buffers: w } = reading;
  const missed = [
    ...(w.wall_ms.p50 <= 0.5 * o.wall_ms.p50 ? [] : [`p50 ${w.wall_ms.p50} ms on 4 threads against ${o.wall_ms.p50} ms in one instance, past half`]),
    ...(w.wall_ms.p95 <= 0.5 * o.wall_ms.p95 ? [] : [`p95 ${w.wall_ms.p95} ms on 4 threads against ${o.wall_ms.p95} ms in one instance, past half`]),
    ...(w.sync_ms.p95 < 0.2 ? [] : [`p95 dirty-page sync ${w.sync_ms.p95} ms a step, not under 0.2 ms`]),
  ];
  const off = [
    ...(REFERENCE_MACS.includes(machine.model ?? '') ? [] : [`model ${machine.model} is none of ${REFERENCE_MACS.join(', ')}`]),
    ...(machine.power === 'ac' ? [] : [`power is ${machine.power}`]),
    ...(machine.lowPowerMode === false ? [] : [`Low Power Mode is ${machine.lowPowerMode}`]),
    ...(machine.thermalState === 'nominal' ? [] : [`thermal state is ${machine.thermalState}`]),
    ...([start, end].every((l) => l <= cores) ? [] : [`1-minute load ${start.toFixed(1)} to ${end.toFixed(1)} on ${cores} cores`]),
  ];
  if (missed.length && off.length) inconclusive(`${missed.join('; ')}, read off a reference Mac at rest (${off.join('; ')})`);
  expect(missed, `under the worker_buffers verdict: ${JSON.stringify(reading)}`).toEqual([]);
});
