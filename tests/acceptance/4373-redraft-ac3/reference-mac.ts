import { availableParallelism, loadavg } from 'node:os';
import { join } from 'node:path';
import { REPO } from '../37/helpers.ts';

export interface Machine {
  model: string | null;
  chip: string | null;
  memoryBytes: number | null;
  power: string | null;
  lowPowerMode: boolean | null;
  thermalState: string | null;
  macosBuild: string | null;
}
interface Reference { name: string; model: string; chip: string; memoryBytes: number }
export interface Load { start: number; end: number }

const benchmark = async (): Promise<{ references: Reference[]; fingerprint(): Machine }> => import(join(REPO, 'scripts/benchmark.mjs'));

export const oneMinuteLoad = (): number => loadavg()[0]!;

export async function thisMachine(): Promise<Machine> {
  return (await benchmark()).fingerprint();
}

export async function referenceMacNamed(machine: Machine): Promise<string | null> {
  const { references } = await benchmark();
  return references.find((r) => r.model === machine.model && r.chip === machine.chip && r.memoryBytes === machine.memoryBytes)?.name ?? null;
}

export const described = (m: Machine): string =>
  `${m.model} / ${m.chip} / ${m.memoryBytes === null ? 'unknown' : m.memoryBytes / 2 ** 30} GiB, macOS ${m.macosBuild}, power ${m.power}, Low Power Mode ${m.lowPowerMode}, thermal state ${m.thermalState}`;

export function whyOnlyAReading(machines: Machine[], loads: Load[]): string[] {
  const why = new Set<string>();
  for (const m of machines) {
    if (m.power !== 'ac') why.add(`power is ${m.power ?? 'unknown'}, not mains`);
    if (m.lowPowerMode !== false) why.add(`Low Power Mode is ${m.lowPowerMode === null ? 'unknown' : 'on'}`);
    if (m.thermalState !== 'nominal') why.add(`thermal state is ${m.thermalState ?? 'unknown'}, not nominal`);
  }
  const cores = availableParallelism();
  const highest = Math.max(...loads.flatMap((l) => [l.start, l.end]));
  if (!Number.isFinite(highest)) why.add('the load at each run\'s start and end was not read');
  else if (highest > cores) why.add(`the one-minute load reached ${highest.toFixed(1)} at a run's start or end, above the ${cores} cores`);
  return [...why];
}

export function howTheReadingJudges(criterion: () => void): string {
  try {
    criterion();
    return 'the reading would pass';
  } catch (error) {
    return `the reading would not pass: ${(error as Error).message.split('\n')[0]}`;
  }
}

export function inconclusiveUnlessFit(unfit: string[], criterion: () => void): void {
  if (unfit.length) throw Error(`INCONCLUSIVE: a reading, not a budget result, because ${unfit.join('; ')}; ${howTheReadingJudges(criterion)}`);
  criterion();
}
