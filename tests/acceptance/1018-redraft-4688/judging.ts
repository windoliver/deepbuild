import { createRequire, syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type TestContext } from 'vitest';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const os = createRequire(import.meta.url)('node:os') as typeof import('node:os');
const machineLoadavg = os.loadavg;

export interface Load { start: number; end: number }
export interface Readings { values: number[]; loads: Load[]; idle: (number | null)[] }
export interface Judged { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason?: string; runs: number[]; limit: number }
interface Machine { model?: unknown; chip?: unknown; memoryBytes?: unknown; power?: unknown; lowPowerMode?: unknown; thermalState?: unknown; macosBuild?: unknown }
interface Reference { model: string; chip: string; memoryBytes: number }
interface IdleMark { at: number; ticks: unknown }
interface Benchmark {
  references: Reference[];
  fingerprint(): Machine;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: (number | null)[] }): Judged;
}

export const coreCount = (): number => os.cpus().length;
export const machineOneMinuteLoad = (): number => machineLoadavg()[0]!;

let planted: number | undefined;
export function plantLoadAboveCores(): number {
  if (planted === undefined) {
    const value = coreCount() * 4;
    Object.defineProperty(os, 'loadavg', { value: (): number[] => [value, value, value], configurable: true, writable: true });
    syncBuiltinESMExports();
    planted = value;
  }
  return planted;
}

const benchmark = (): Promise<Benchmark> => {
  plantLoadAboveCores();
  return import(join(REPO, 'scripts/benchmark.mjs')) as Promise<Benchmark>;
};

export async function timedRuns(count: number, run: (index: number) => Promise<number>): Promise<Readings> {
  const { idleMark, idleSince } = await benchmark();
  const readings: Readings = { values: [], loads: [], idle: [] };
  for (let r = 0; r < count; r++) {
    const start = os.loadavg()[0]!;
    const mark = idleMark();
    readings.values.push(await run(r));
    readings.idle.push(idleSince(mark));
    readings.loads.push({ start, end: os.loadavg()[0]! });
  }
  return readings;
}

const fitReference = (machine: Machine, references: readonly Reference[]): boolean =>
  references.some((r) => machine.model === r.model && machine.chip === r.chip && machine.memoryBytes === r.memoryBytes)
  && machine.power === 'ac' && machine.lowPowerMode === false && machine.thermalState === 'nominal'
  && typeof machine.macosBuild === 'string' && machine.macosBuild !== '';

export async function judged(limit: number, readings: Readings): Promise<{ result: Judged; fit: boolean }> {
  const { fingerprint, judgeLimit, references } = await benchmark();
  const machine = fingerprint();
  const result = judgeLimit({ limit, runs: readings.values, fingerprint: machine, loads: readings.loads, idle: readings.idle });
  return { result, fit: fitReference(machine, references) };
}

const everyRunLeftACore = (readings: Readings): boolean => readings.idle.every((cores) => cores !== null && cores >= 1000);

export const shownReadings = (readings: Readings): string =>
  `idle ${JSON.stringify(readings.idle)} thousandths of a core; planted one-minute loads ${readings.loads.map(({ start, end }) => `${start.toFixed(1)}→${end.toFixed(1)}`).join(', ')}; this machine's own one-minute load ${machineOneMinuteLoad().toFixed(1)} on ${coreCount()} cores`;

export function settle(ctx: TestContext, verdict: { result: Judged; fit: boolean }, readings: Readings, what: string): void {
  const { result, fit } = verdict;
  if (result.status === 'BLOCKED') expect.fail(`BLOCKED: ${result.reason ?? ''}; ${what}`);
  if (result.status === 'INCONCLUSIVE' && !(fit && everyRunLeftACore(readings))) ctx.skip(`INCONCLUSIVE: ${result.reason ?? ''}; ${what}`);
  expect(result.status, `${result.status === 'INCONCLUSIVE' ? 'on a fit reference Mac with a core or more idle over every run the judge may not read INCONCLUSIVE, so it read the planted load' : 'the judge'}: ${result.reason ?? ''}; ${what}`).toBe('PASS');
}

export function p95(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(0.95 * sorted.length) - 1)]!;
}
