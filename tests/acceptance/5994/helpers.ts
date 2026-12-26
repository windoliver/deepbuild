import { DOLL, HERO, LAB, ask as askPlanted, bodyId, keep, sceneOf, type JsonObject, type JsonValue, type On, type Planted as Planted944 } from '../944/helpers.ts';
import { CHARACTER, SKELETON, type V3 } from '../944/rig.ts';
import { HALF, MASS, PAIR_KINDS, SETTLED_Y, carWorld, kart, kartOf, vehicleInputs } from '../251/helpers.ts';
import { rowsOf, type Row } from '../182/helpers.ts';

export { TIMEOUT, arr, hashesOf, inconclusive, keep, none, num, obj, prebuild, show, useTemp, type JsonObject, type JsonValue, type On } from '../944/helpers.ts';
export { DOLL, HERO, LAB, MASS, PAIR_KINDS, bodyId, kartOf, rowsOf, type Row, type V3 };

export const AC = { 1: 'AC1 #5994.25545e75', 2: 'AC2 #5994.621cb71a', 3: 'AC3 #5994.723d4a13', 4: 'AC4 #5994.31f1310f' } as const;
export type Planted = 'knock_keeps_character' | 'knock_without_floor' | 'checkpoint_drops_knock';
export const ask = (calls: JsonObject[], planted?: Planted): JsonObject[] => askPlanted(calls, planted as unknown as Planted944 | undefined);

export const RATE = 120;
export const KART = 'kart';
export const WALKER = 'walker';
export const KNOCK: JsonObject = { speed: 4, ragdoll: DOLL };
export const LINUX_ARM = 'aarch64-unknown-linux-gnu';

const KG: Record<string, number> = { pelvis: 12, spine: 12, chest: 17, neck: 1.5, head: 5, upper_arm: 2.2, forearm: 1.6, thigh: 8, shin: 3.4, foot: 1.05 };
export const kgOf = (bone: string): number => KG[bone.replace(/_[lr]$/, '')]!;
export const FIXTURE_MAP: JsonObject = Object.fromEntries(SKELETON.map((b) => [b.name, {
  radius: b.radius, ...(b.length === undefined ? {} : { length: b.length }), mass: kgOf(b.name), swing: [b.swing, b.swing], twist: b.twist, mode: 'free',
}]));

export const CAPSULE = { half_height: 0.65, radius: 0.3 };
const SOLE_Y = 0.06;
const OFFSET = 0.01;
export const STANDING: V3 = [0, CAPSULE.half_height + CAPSULE.radius + OFFSET, 0];
export const frontOf = (z: number): number => z + HALF[2];
export const gapTo = (z: number): number => -CAPSULE.radius - frontOf(z);
export const startFor = (step: number, speed: number): V3 => [0, SETTLED_Y, -CAPSULE.radius - HALF[2] - ((step - 0.5) * speed) / RATE];

export interface Fixture { step: number; speed: number; map?: JsonObject; car?: JsonObject; shapes?: JsonObject }
export function townWorld(f: Fixture): JsonObject {
  return carWorld(kart(startFor(f.step, f.speed), { sleep: false, velocity: { linear: [0, 0, f.speed] }, ...f.car }), {
    capacity: { bodies: 32, shapes: 32, joints: 32, contacts: 2048, particles: 0 },
    inputs: { ...vehicleInputs(), walk: { kind: 'move', targets: [WALKER] } },
    ragdolls: { [DOLL]: { skin: HERO, map: f.map ?? FIXTURE_MAP } },
  }, {
    shapes: { person: { kind: 'capsule', ...CAPSULE }, ...f.shapes },
    bodies: { [WALKER]: { kind: 'character', shapes: [{ shape: 'person', contact_material: 'shell' }], pose: { pos: STANDING }, character: { knock: KNOCK } } },
  });
}
export function meeting(store: string, f: Fixture): On {
  const scene = sceneOf({ title: 'A car meets a person', sha: keep(store, CHARACTER.glb), at: [0, -SOLE_Y, 0], clip: null, span: '6s', world: townWorld(f) });
  return { scene: { ...scene, description: 'A car meets a person: a #5994 acceptance fixture.' }, evidence: store };
}

const on = (o: On): JsonObject => ({ scene: o.scene, world: LAB, evidence: o.evidence });
export const bakeCall = (o: On, steps: number, track: JsonObject[] = [], extra: JsonObject = {}): JsonObject => ({ call: 'bake', ...on(o), steps, track, ...extra });
export const seekCall = (o: On, steps: number, store: string, to: number): JsonObject => ({ call: 'seek', ...on(o), steps, track: [], store, to, play: 0 });
export const goldenCall = (o: On, steps: number, store: string): JsonObject => ({ call: 'golden', ...on(o), steps, track: [], store, verify_on: [LINUX_ARM] });
export const verifyCall = (o: On, steps: number, golden: JsonObject): JsonObject => ({ call: 'golden_verify', golden, ...on(o), steps, track: [] });

export interface Knocked { step: number; speed: number; names: JsonValue[] }
export const knocksIn = (rows: Row[]): Knocked[] => rows.filter((r) => r.kind === 'knocked')
  .map((r) => ({ step: r.step, speed: typeof r.raw['speed'] === 'number' ? r.raw['speed'] : NaN, names: [r.raw['vehicle'] ?? null, r.raw['character'] ?? null, r.a, r.b] }));
