import { loadavg } from 'node:os';
import { join } from 'node:path';
import { REPO, type Obj } from '../1015-redraft-4644a/helpers.ts';

export interface Load { start: number; end: number }
export interface Readings { values: number[]; loads: Load[]; idle: (number | null)[] }
export interface Judged { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason?: string; runs: number[]; limit: number; margin?: number }
interface IdleMark { at: number; ticks: unknown }
interface Benchmark {
  fingerprint(): Obj;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Obj; loads: Load[]; idle: (number | null)[] }): Judged;
}

const benchmark = (): Promise<Benchmark> => import(join(REPO, 'scripts/benchmark.mjs')) as Promise<Benchmark>;
const oneMinuteLoad = (): number => loadavg()[0]!;

export async function readRuns(count: number, run: (index: number) => number): Promise<Readings> {
  const { idleMark, idleSince } = await benchmark();
  const readings: Readings = { values: [], loads: [], idle: [] };
  for (let r = 0; r < count; r++) {
    const start = oneMinuteLoad();
    const mark = idleMark();
    readings.values.push(run(r));
    readings.idle.push(idleSince(mark));
    readings.loads.push({ start, end: oneMinuteLoad() });
  }
  return readings;
}

export async function judgeReadings(limit: number, readings: Readings): Promise<Judged> {
  const { fingerprint, judgeLimit } = await benchmark();
  return judgeLimit({ limit, runs: readings.values, fingerprint: fingerprint(), loads: readings.loads, idle: readings.idle });
}

export async function fitGate(spans: Readings): Promise<Judged> {
  const { fingerprint, judgeLimit } = await benchmark();
  return judgeLimit({ limit: 1, runs: spans.values.map(() => 0), fingerprint: fingerprint(), loads: spans.loads, idle: spans.idle });
}

export const shownReadings = (readings: Readings): string =>
  `idle ${JSON.stringify(readings.idle)} thousandths of a core; one-minute loads ${readings.loads.map(({ start, end }) => `${start.toFixed(1)}→${end.toFixed(1)}`).join(', ')}`;
