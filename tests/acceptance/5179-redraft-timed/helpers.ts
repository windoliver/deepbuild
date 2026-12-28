import { expect } from 'vitest';
import { DOC, arr, bench, median, obj, one, physics, show, type Bench, type JsonObject } from '../213/helpers.ts';
import { withoutLogic } from '../213/fixtures.ts';
import { VOLLEY_WRITES, perItemNumber, runLogic, syncParams, volley } from '../3979/helpers.ts';
import { ITEMS, LEVEL, QUERIES, levelRays, levelScene } from '../5179/helpers.ts';

export const STEPS = 30;
export const RUNS = 5;
export const LIMIT_MS = 1.0;

export interface Reading { calls: number[][]; hits: number[][]; fuel: number[][]; ns: number[][]; worldHashes: string[] }
export function twoVolleys(bin: string, evidence: string, what: string): Reading {
  const program = volley(Buffer.concat(levelRays()), QUERIES, 'level_5179');
  const scene = levelScene(evidence, Object.fromEntries(ITEMS.map((id) => [id, { program, params: syncParams(QUERIES, { writes: VOLLEY_WRITES, budget: { fuel: 4_000_000 } }) }])));
  const { reply, steps } = runLogic(bin, evidence, DOC(52), scene, STEPS, what, { threads: 2, itemOrder: 'concurrent' });
  expect(reply['traps'] ?? [], `${what}: neither item traps`).toEqual([]);
  return {
    calls: ITEMS.map((id) => steps.map((s) => one(s, `${id}.calls`, what))),
    hits: ITEMS.map((id) => steps.map((s) => one(s, `${id}.hits`, what))),
    fuel: ITEMS.map((id) => steps.map((s) => perItemNumber(s, 'fuel', id, what))),
    ns: ITEMS.map((id) => steps.map((s) => perItemNumber(s, 'query_ns', id, what))),
    worldHashes: steps.map((s) => String(obj(s['world_hashes'], `${what}: step ${String(s['step'])}'s world_hashes`)[LEVEL])),
  };
}

export const summedQueryMs = (r: Reading): number => median(Array.from({ length: STEPS - 1 }, (_, j) => (r.ns[0]![j + 1]! + r.ns[1]![j + 1]!) / 1e6));

export function bakedLevelHashes(evidence: string): string[] {
  const [baked] = physics([{ call: 'bake', scene: withoutLogic(levelScene(evidence, {})), world: LEVEL, steps: 2 * STEPS, read: [] }]);
  return arr(baked!['step_hashes'], `deep-physics' bake of the level: ${show(baked).slice(0, 400)}`).map(String);
}

export interface IdleBench extends Bench {
  idleMark: () => unknown;
  idleSince: (mark: unknown) => number | null;
  references: { name: string; model: string; chip: string; memoryBytes: number }[];
}
export const idleBench = async (): Promise<IdleBench> => (await bench()) as IdleBench;

export interface Measured<T> { value: T; load: { start: number; end: number }; idle: number | null }
export function measuredRun<T>(b: IdleBench, load: () => number, run: () => T): Measured<T> {
  const start = load();
  const mark = b.idleMark();
  const value = run();
  const idle = b.idleSince(mark);
  return { value, load: { start, end: load() }, idle };
}

export function offReferenceMac(b: IdleBench, machine: JsonObject): string[] {
  const off: string[] = [];
  if (!b.references.some((r) => r.model === machine['model'] && r.chip === machine['chip'] && r.memoryBytes === machine['memoryBytes'])) off.push(`${show(machine['model'])} (${show(machine['chip'])}, ${show(machine['memoryBytes'])} bytes) is none of ${b.references.map((r) => r.name).join(', ')}`);
  if (machine['power'] !== 'ac') off.push(`power is ${show(machine['power'])}, not mains`);
  if (machine['lowPowerMode'] !== false) off.push(`Low Power Mode is ${show(machine['lowPowerMode'])}, not off`);
  if (machine['thermalState'] !== 'nominal') off.push(`thermal state is ${show(machine['thermalState'])}, not nominal`);
  if (!machine['macosBuild']) off.push('the macOS build is missing');
  return off;
}
