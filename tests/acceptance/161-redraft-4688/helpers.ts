import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect, type TestContext } from 'vitest';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const HERE = fileURLToPath(new URL('./', import.meta.url));
export const PACK = join(REPO, 'packs', 'fx-1.0.0');
export const TIMEOUT = 14_400_000;

export type Machine = Record<string, unknown>;
export interface Load { start: number; end: number }
export interface Verdict { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; limit?: number; runs?: number[]; margin?: number; reason?: string }
interface Reference { name: string; model: string; chip: string; memoryBytes: number; cores: number }
interface Benchmark {
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: (number | null)[] }): Verdict;
  fingerprint(): Machine;
  references: Reference[];
}

export const benchmark = (): Promise<Benchmark> => import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href) as Promise<Benchmark>;

export interface Operator { id: string; cost: { ns_per_px: number } }
export const operators = (): Operator[] => Object.values((JSON.parse(readFileSync(join(PACK, 'pack.json'), 'utf8')) as { operators: Record<string, Operator> }).operators);

const cleanEnv = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  !key.startsWith('DEEP_') && !key.startsWith('CLAUDE') && !['NODE_OPTIONS', 'NODE_TEST_CONTEXT'].includes(key)));

export function driver<T>(id: string, script: string, args: string[]): T {
  const ran = spawnSync(process.execPath, ['--import', pathToFileURL(join(HERE, 'load-pin.mjs')).href, join(HERE, script), ...args], {
    cwd: REPO, env: cleanEnv(), encoding: 'utf8', maxBuffer: 256 << 20,
    // deadline: release builds and six measured runs take well under an hour on a reference Mac; four hours only turns a hang into BLOCKED
    timeout: TIMEOUT,
  });
  const line = (ran.stdout ?? '').split('\n').filter((l) => l.startsWith('{"driver"')).at(-1);
  if (!line) throw Error(`BLOCKED ${id}: node ${script} exited ${ran.status ?? ran.signal} with no report: ${(ran.stderr ?? '').slice(-3000)}`);
  return JSON.parse(line) as T;
}

export async function unfit(machine: Machine): Promise<string[]> {
  const { references } = await benchmark();
  const out: string[] = [];
  if (!references.some((r) => r.model === machine['model'] && r.chip === machine['chip'] && r.memoryBytes === machine['memoryBytes']))
    out.push(`${String(machine['model'])} (${String(machine['chip'])}, ${String(machine['memoryBytes'])} bytes) is none of ${references.map((r) => r.name).join(', ')}`);
  if (machine['power'] !== 'ac') out.push(`power is ${JSON.stringify(machine['power'] ?? null)}, not mains`);
  if (machine['lowPowerMode'] !== false) out.push(`Low Power Mode is ${JSON.stringify(machine['lowPowerMode'] ?? null)}`);
  if (machine['thermalState'] !== 'nominal') out.push(`the thermal state is ${JSON.stringify(machine['thermalState'] ?? null)}`);
  if (!machine['macosBuild']) out.push('the macOS build is missing');
  return out;
}

export function pinned(id: string, cores: number, loads: Load[]): void {
  const low = loads.filter((load) => !(load.start > cores && load.end > cores));
  if (low.length) throw Error(`BLOCKED ${id}: the load stand-in didn't take: loads ${JSON.stringify(loads)} on ${cores} cores`);
}

export function showRuns(id: string, what: string, readings: number[], unit: string, loads: Load[], idle: (number | null)[]): void {
  readings.forEach((reading, k) => {
    console.log(`${id} ${what} run ${k + 1}: ${reading} ${unit}, idle ${idle[k]} thousandths of a core, one-minute load ${loads[k]?.start} at its start and ${loads[k]?.end} at its end`);
  });
}

export function decide(ctx: TestContext, id: string, what: string, verdicts: { name: string; verdict: Verdict }[], idle: (number | null)[], notFit: string[]): void {
  for (const { name, verdict } of verdicts) console.log(`${id} ${what}: ${name} reads ${verdict.status} on ${JSON.stringify(verdict.runs)} against ${verdict.limit}${verdict.reason ? `: ${verdict.reason}` : ''}`);
  const blocked = verdicts.filter((v) => v.verdict.status === 'BLOCKED');
  if (blocked.length) throw Error(`BLOCKED ${id} ${what}: ${blocked.map((v) => `${v.name}: ${v.verdict.reason}`).join('; ')}`);
  const failed = verdicts.filter((v) => v.verdict.status === 'FAIL');
  expect(failed.map((v) => v.name), `FAIL ${id} ${what}: ${failed.map((v) => `${v.name}: ${v.verdict.reason}`).join('; ')}`).toEqual([]);
  const open = verdicts.filter((v) => v.verdict.status === 'INCONCLUSIVE');
  if (!open.length) return;
  const loaded = idle.flatMap((cores, k) => (cores === null || !Number.isFinite(cores) || cores < 1000 ? [`run ${k + 1} left ${cores} thousandths of a core idle`] : []));
  if (notFit.length || loaded.length) {
    ctx.skip(`INCONCLUSIVE ${id} ${what}: ${[...notFit, ...loaded].join('; ')}; the judge: ${open[0]!.verdict.reason}`);
    return;
  }
  expect(open.map((v) => v.name), `FAIL ${id} ${what}: the judge read INCONCLUSIVE on a fit reference Mac with every run leaving one core or more idle (${idle.join(', ')} thousandths), so it decided by something other than idle: ${open.map((v) => `${v.name}: ${v.verdict.reason}`).join('; ')}`).toEqual([]);
}
