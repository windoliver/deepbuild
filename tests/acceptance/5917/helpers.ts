import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { isObject, physics as runPhysics, show, type JsonObject, type JsonValue, type Planted as RunnerPlanted } from '../191/helpers.ts';

export { prebuild, REPO, TIMEOUT, isObject, show, type JsonObject, type JsonValue } from '../191/helpers.ts';

export const AC = {
  1: 'AC1 #5917.c42ae48b', 2: 'AC2 #5917.e37e2feb', 3: 'AC3 #5917.f9ae1d77', 4: 'AC4 #5917.49e35941', 5: 'AC5 #5917.324d0f38', 6: 'AC6 #5917.e37f58d5',
} as const;

export type Planted =
  | 'coupling_dropped'
  | 'coupled_hinges_damped'
  | 'rack_opposite_sign'
  | 'checkpoint_drops_couplings'
  | 'caps_allow_dynamic_gear';

export const RATE = 120;
export const G = 9.81;
export const WITHIN = 0.001;
export const STRING_WITHIN = 1e-4;
export const PULLEYS = [
  { name: 'coupled/pulley_2_1', mass: 2, steps: 60, printed: '3.270' },
  { name: 'coupled/pulley_5_1', mass: 5, steps: 60, printed: '6.540' },
  { name: 'coupled/pulley_20_1', mass: 20, steps: 48, printed: '8.876' },
] as const;
export const GEAR = { name: 'coupled/gear_pair_2_1', steps: 60, printed: '-4.167' } as const;
export const RACK = { name: 'coupled/rack_pinion', steps: 60, printed: '2.5' } as const;
export const FIXTURES = [...PULLEYS, GEAR, RACK];

export const fmt = (x: number, digits = 5): string => (Number.isFinite(x) ? String(+x.toFixed(digits)) : String(x));
export const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');
export const off = (got: number, want: number): number => (got - want) / Math.abs(want);
export const none = (failures: string[]): void => expect(failures, failures.join('\n')).toEqual([]);

export const physics = (calls: JsonObject[], planted?: Planted): JsonObject[] =>
  runPhysics(calls, planted ? { build: 'release', planted: planted as unknown as RunnerPlanted } : { build: 'release' });

export function withStore<T>(use: (store: string) => T): T {
  const store = mkdtempSync(join(tmpdir(), 'deep-5917-store-'));
  try { return use(store); } finally { rmSync(store, { recursive: true, force: true }); }
}

const entry = (doc: JsonObject, map: string, id: string): JsonObject => {
  const held = doc[map];
  const v = isObject(held) ? held[id] : undefined;
  expect(isObject(v), `${map}/${id} is in the world: ${show(held)}`).toBe(true);
  return v as JsonObject;
};

export interface Fixture { name: string; world: JsonObject; steps: JsonValue | undefined }
let shipped: JsonObject[] | undefined;
export function fixture(name: string): Fixture {
  shipped ??= (physics([{ call: 'behavior_fixtures' }])[0]!['fixtures'] as JsonValue[]).filter(isObject);
  const f = shipped.find((x) => x['name'] === name);
  expect(f !== undefined, `the behavior kit has the fixture ${name}`).toBe(true);
  return { name, world: f!['world'] as JsonObject, steps: f!['steps'] };
}

export interface Coupled { id: string; joint: JsonObject; of: [string, string]; first: JsonObject; second: JsonObject; names: string[] }
export function coupledBy(world: JsonObject, kind: 'gear' | 'rack' | 'pulley'): Coupled {
  const found = Object.entries(world['joints'] as JsonObject).filter(([, j]) => isObject(j) && j['kind'] === kind);
  expect(found.length, `the world has one ${kind}: ${show(world['joints'])}`).toBe(1);
  const [id, joint] = found[0] as [string, JsonObject];
  expect(Array.isArray(joint['of']) && joint['of'].length === 2, `${id}'s of names two joints: ${show(joint)}`).toBe(true);
  const of = joint['of'] as [string, string];
  return { id, joint, of, first: entry(world, 'joints', of[0]), second: entry(world, 'joints', of[1]), names: [id, ...of] };
}

export const bodyOf = (world: JsonObject, joint: JsonObject): JsonObject => entry(world, 'bodies', String(joint['b']));
export const positionOf = (body: JsonObject): number[] => (body['pose'] as JsonObject)['pos'] as number[];
export function radiusOf(world: JsonObject, joint: JsonObject): JsonValue | undefined {
  const uses = bodyOf(world, joint)['shapes'] as JsonObject[];
  return entry(world, 'shapes', String(uses[0]!['shape']))['radius'];
}

export interface Reading { accel: number; coordinates: number[] }
export function parabolaAcceleration(samples: number[]): number {
  const n = samples.length;
  const square = samples.map((_, k) => (k - (n - 1) / 2) ** 2);
  const mean = square.reduce((a, b) => a + b, 0) / n;
  const curve = square.map((s) => s - mean);
  const along = curve.reduce((sum, c, k) => sum + c * samples[k]!, 0);
  return (2 * along * RATE * RATE) / curve.reduce((sum, c) => sum + c * c, 0);
}

export const bake = (world: JsonObject, steps: number, extra: JsonObject = {}): JsonObject => ({ call: 'bake', world, steps, frame_rate: `${RATE}/1`, ...extra });
export function baked(reply: JsonObject | undefined, what: string): JsonObject {
  expect(reply?.['ok'], `${what} bakes: ${show(reply)}`).toBe(true);
  return reply!;
}
export const hashesOf = (reply: JsonObject): string[] => reply['step_hashes'] as string[];

export function pathOf(reply: JsonObject, body: string, steps: number): number[][] {
  const path = ((reply['bodies'] as JsonObject)[body] as JsonObject[]).map((s) => s['pos'] as number[]);
  expect(path.length, `${body} has a state at each of ${steps} steps and its start`).toBe(steps + 1);
  return path;
}

export function jointCoordinates(world: JsonObject, joint: string, steps: number, planted?: Planted): number[] {
  const outputs = { ...(isObject(world['outputs']) ? world['outputs'] : {}), coordinate_5917: { from: joint, read: 'joint_coordinate' } };
  const reply = baked(physics([bake({ ...world, outputs }, steps)], planted)[0], `the world reading ${joint}'s coordinate`);
  const series = ((reply['outputs'] as JsonObject)['series'] as JsonObject)['coordinate_5917'] as JsonValue[];
  expect(series?.length, `${joint} has a coordinate at each of ${steps} steps and its start`).toBe(steps + 1);
  return series.map((v) => (Array.isArray(v) ? v[0] : v) as number);
}
export const radians = (degrees: number[]): number[] => degrees.map((d) => (d * Math.PI) / 180);

const kits = new Map<string, JsonObject[]>();
export function kitRow(name: string, planted?: Planted): JsonObject {
  const key = planted ?? 'shipped';
  if (!kits.has(key)) kits.set(key, (physics([{ call: 'behavior_kit' }], planted)[0]!['results'] as JsonValue[]).filter(isObject));
  const rows = kits.get(key)!.filter((r) => r['fixture'] === name);
  expect(rows.length, `the kit's report holds ${name} once`).toBe(1);
  return rows[0]!;
}

export function passingRowFailures(row: JsonObject, printed: string): string[] {
  const want = Number(printed);
  const { measured, answer, tolerance, result } = row;
  const out: string[] = [];
  const halfDigit = 0.5 * 10 ** -(printed.split('.')[1] ?? '').length;
  if (result !== 'pass') out.push(`the kit row doesn't pass: ${show(row)}`);
  if (typeof answer !== 'number' || Math.abs(answer - want) > halfDigit + 1e-9) out.push(`the kit row's answer is ${show(answer)}, not ${printed}`);
  if (typeof measured !== 'number' || Math.abs(off(measured, want)) > WITHIN + halfDigit / Math.abs(want)) out.push(`the kit row measured ${show(measured)}, not ${printed} within 0.1%`);
  if (!isObject(tolerance) || tolerance['relative'] !== WITHIN) out.push(`the kit row's tolerance is ${show(tolerance)}, not 0.1%`);
  return out;
}

export function brokenRowFailures(row: JsonObject, names: string[]): string[] {
  const out: string[] = [];
  if (row['result'] !== 'fail') out.push(`the kit row of the planted program reads ${show(row['result'])}, not fail`);
  if (!names.includes(String(row['joint']))) out.push(`the kit row's joint is ${show(row['joint'])}, not one of ${names.join(', ')}`);
  if (typeof row['what'] !== 'string' || !names.some((n) => (row['what'] as string).includes(n))) out.push(`the kit row's what names none of ${names.join(', ')}: ${show(row['what'])}`);
  return out;
}

export function settingFailures(world: JsonObject, joints: JsonObject[]): string[] {
  const out: string[] = [];
  for (const [key, want] of [['mode', 'dynamic'], ['step_rate', RATE], ['substeps', 4]] as const) if (world[key] !== want) out.push(`${key} is ${show(world[key])}, not ${want}`);
  if (joints.some((j) => j['articulated'] !== true)) out.push(`a coupled joint isn't articulated: ${show(joints)}`);
  if (joints[0]!['a'] !== joints[1]!['a']) out.push(`the coupled joints hang from ${show(joints[0]!['a'])} and ${show(joints[1]!['a'])}, not one root`);
  return out;
}

export const same = (got: JsonValue | undefined, want: number, what: string): string[] =>
  (typeof got === 'number' && Math.abs(got - want) <= 1e-6 * Math.max(1, Math.abs(want)) ? [] : [`${what} is ${show(got)}, not ${want}`]);

export function roomier(world: JsonObject): JsonObject {
  const next = structuredClone(world);
  const capacity = next['capacity'];
  if (isObject(capacity)) for (const key of ['bodies', 'shapes', 'joints']) if (typeof capacity[key] === 'number') capacity[key] += 1;
  return next;
}
