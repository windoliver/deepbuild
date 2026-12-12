import os from 'node:os';
import { syncBuiltinESMExports } from 'node:module';

export const CORES = os.cpus().length;
export const PLANTED_LOAD = CORES * 8 + 1;
os.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();

const benchmark = await import('../../../scripts/benchmark.mjs');
export const { judgeLimit, fingerprint, idleMark, idleSince, references } = benchmark;

export const loadNow = () => os.loadavg()[0];

export function unfit(machine) {
  const problems = [];
  if (!references.some((reference) => ['model', 'chip', 'memoryBytes'].every((key) => machine?.[key] === reference[key])))
    problems.push(`not a reference Mac: model ${machine?.model ?? null}, chip ${machine?.chip ?? null}, memory ${machine?.memoryBytes ?? null} bytes`);
  if (machine?.power !== 'ac') problems.push(`power is ${machine?.power ?? null}, not mains`);
  if (machine?.lowPowerMode !== false) problems.push(`Low Power Mode is ${machine?.lowPowerMode ?? null}`);
  if (machine?.thermalState !== 'nominal') problems.push(`thermal state is ${machine?.thermalState ?? null}`);
  if (!machine?.macosBuild) problems.push('the macOS build is missing');
  return problems;
}

export const short = (idle) => idle.flatMap((cores, k) => (Number.isFinite(cores) && cores >= 1000 ? [] : [`run ${k + 1} left ${cores ?? 'unread'} thousandths of a core idle`]));
