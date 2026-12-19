import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect } from 'vitest';
import {
  CARGO_ENV, REPO, STEP, TARGET, TIMEOUT, arr, camera, isObject, markBox, names, obj, physics, sceneDoc, show, statesOf,
  type JsonObject, type JsonValue, type Kept, type PhysicsPlanted, type Program, type State,
} from '../1834/helpers.ts';
import { assemble } from '../538/helpers.ts';

export {
  TIMEOUT, asTrack, keptText, prebuild, prebuildShows, presented, putEvidence, runShow, scenario, show, showCall, showWith,
  statesOf, useTemp, type JsonObject, type Kept, type State,
} from '../1834/helpers.ts';

export const AC = {
  1: '#5987.820d662b', 2: '#5987.bac6bdb1', 3: '#5987.68f45c4f', 4: '#5987.19008e05', 5: '#5987.ebdd6854',
} as const;

export type Planted = 'thrust_world_axes' | 'thrust_at_centre' | 'checkpoint_drops_thrust';
export const WORLD_AXES: Planted = 'thrust_world_axes';
export const AT_CENTRE: Planted = 'thrust_at_centre';
export const DROPS_THRUST: Planted = 'checkpoint_drops_thrust';

export const G = 9.81;
export const RATE = 120;
export const KIND = 'thrust';
export type V3 = [number, number, number];

export function ask(calls: JsonObject[], planted?: Planted, where = ''): JsonObject[] {
  return physics(calls, { ...(planted ? { planted: planted as unknown as PhysicsPlanted } : {}), where: where || (planted ?? '') });
}

export function world(parts: JsonObject): JsonObject {
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: RATE, substeps: 4, gravity: [0, -G, 0], seed: 5987, mode: 'dynamic',
    capacity: { bodies: 32, shapes: 32, joints: 4, contacts: 128, particles: 0 },
    backend: { name: 'rapier3d', version: '=0.36.1' },
    ...parts,
  };
}
const use = (shape: string, material = 'm'): JsonObject[] => [{ shape, contact_material: material }];
export const thrust = (step: number, target: string, data: JsonObject): JsonObject => ({ step, kind: KIND, target, data });
export const bake = (w: JsonObject, steps: number, track: JsonObject[], read: string[], extra: JsonObject = {}): JsonObject =>
  ({ call: 'bake', world: w, track, steps, read, ...extra });
export const checkCall = (w: JsonObject): JsonObject => ({ call: 'check', world: w });
export const seekCall = (w: JsonObject, track: JsonObject[], steps: number, store: string, to: number, read: string[]): JsonObject =>
  ({ call: 'seek', world: w, track, steps, store, to, play: steps - to, read });

export const fmt = (x: number, digits = 5): string => (Number.isFinite(x) ? Number(x.toPrecision(digits)).toString() : String(x));
export const near = (x: number, want: number, share: number): boolean => Math.abs(x - want) <= Math.abs(want) * share;
const sub = (a: readonly number[], b: readonly number[]): V3 => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const add = (a: readonly number[], b: readonly number[]): V3 => [a[0]! + b[0]!, a[1]! + b[1]!, a[2]! + b[2]!];
const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: readonly number[], b: readonly number[]): V3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
export const size = (a: readonly number[]): number => Math.hypot(a[0]!, a[1]!, a[2]!);
export function rotate(q: readonly number[], v: readonly number[]): V3 {
  const [x, y, z, w] = q as [number, number, number, number];
  const u: V3 = [x, y, z];
  const t = cross(u, v).map((c) => 2 * c) as V3;
  return add(add(v, t.map((c) => c * w)), cross(u, t));
}
export const where = (p: readonly number[]): string => `(${p.map((x) => fmt(x, 4)).join(', ')})`;

export const BALL = 'ball';
export const SPHERE_MASS = 2;
export const SPHERE_RADIUS = 0.5;
export const SPIN = 90;
export const FORCE = 4;
export const OMEGA = (SPIN * Math.PI) / 180;
export const PEAK = (2 * FORCE) / (SPHERE_MASS * OMEGA);
export const ALONG_X = (2 * Math.PI * FORCE) / (SPHERE_MASS * OMEGA ** 2);
export const TURN_STEPS = 4 * RATE;
export function turningWorld(withThrust = true): JsonObject {
  return world({
    contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 } },
    shapes: { ball: { kind: 'sphere', radius: SPHERE_RADIUS } },
    bodies: {
      [BALL]: { kind: 'dynamic', shapes: use('ball'), pose: { pos: [0, 0, 0] }, mass: SPHERE_MASS, gravity_scale: 0, sleep: false, velocity: { linear: [0, 0, 0], angular: [0, SPIN, 0] } },
    },
    ...(withThrust ? { inputs: { push: { kind: KIND, targets: [BALL] } } } : {}),
  });
}
export const TURN_TRACK: JsonObject[] = [thrust(0, BALL, { force: [0, 0, FORCE] })];

export interface Turn { peak: number; peakStep: number; endSpeed: number; moved: V3 }
export function turnOf(reply: JsonObject, what: string): Turn {
  const s = statesOf(reply, BALL, TURN_STEPS + 1, what);
  const speeds = s.map((x) => size(x.linear));
  let peakStep = 0;
  for (const [k, v] of speeds.entries()) if (v > speeds[peakStep]!) peakStep = k;
  return { peak: speeds[peakStep]!, peakStep, endSpeed: speeds[TURN_STEPS]!, moved: sub(s[TURN_STEPS]!.pos, s[0]!.pos) };
}
export function turnFailures(t: Turn): string[] {
  const out: string[] = [];
  const due: V3 = [ALONG_X, 0, 0];
  if (!near(t.peak, PEAK, 0.01)) out.push(`${BALL}: its peak speed is ${fmt(t.peak)} m/s at step ${t.peakStep}, not 2F ÷ (m ω) = ${fmt(PEAK, 4)} m/s within 1%`);
  if (!(t.endSpeed < 0.01 * PEAK)) out.push(`${BALL}: after one turn, at 4 s, it moves at ${fmt(t.endSpeed)} m/s, not under 1% of its peak speed of ${fmt(PEAK, 4)} m/s`);
  if (!near(t.moved[0], ALONG_X, 0.01) || Math.hypot(t.moved[1], t.moved[2]) > 0.01 * ALONG_X) {
    out.push(`${BALL}: after one turn it has moved to ${where(t.moved)} m from where it started, where ${where(due)} m, ${fmt(ALONG_X, 4)} m along +X within 1%, is due`);
  }
  return out;
}

export const RIM = 'rim';
export const TWIST = 'twist';
export const RIM_AT: V3 = [0.5, 0, 0];
export const HALF_SECOND = RATE / 2;
export const INERTIA = 0.4 * 1 * 0.5 ** 2;
export const RIM_SPIN = ((-0.5 * 0.5) / INERTIA) * (180 / Math.PI);
export const TWIST_SPIN = ((1 * 0.5) / INERTIA) * (180 / Math.PI);
export function spinWorld(): JsonObject {
  const ball = (pos: V3): JsonObject => ({ kind: 'dynamic', shapes: use('ball'), pose: { pos }, mass: 1, gravity_scale: 0, sleep: false });
  return world({
    contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 } },
    shapes: { ball: { kind: 'sphere', radius: 0.5 } },
    bodies: { [RIM]: ball([0, 0, 0]), [TWIST]: ball([0, 0, 20]) },
    inputs: { push: { kind: KIND, targets: [RIM, TWIST] } },
  });
}
export const SPIN_TRACK: JsonObject[] = [
  thrust(0, RIM, { force: [0, 0, 1], at: RIM_AT }),
  thrust(0, TWIST, { torque: [0, 1, 0] }),
];
export interface Spins { rim: number; twist: number }
export function spinsOf(reply: JsonObject, what: string): Spins {
  const at = (id: string): number => statesOf(reply, id, HALF_SECOND + 1, what)[HALF_SECOND]!.angular[1];
  return { rim: at(RIM), twist: at(TWIST) };
}
export function spinFailures(s: Spins): string[] {
  const out: string[] = [];
  if (!near(s.rim, RIM_SPIN, 0.01)) out.push(`${RIM}: under 1 N along its own +Z at its local point (0.5, 0, 0) its angular_velocity about Y at 0.5 s is ${fmt(s.rim, 4)}°/s, not τ t ÷ I = ${fmt(RIM_SPIN, 4)}°/s within 1%`);
  if (!near(s.twist, TWIST_SPIN, 0.01)) out.push(`${TWIST}: under 1 N·m about its own +Y its angular_velocity about Y at 0.5 s is ${fmt(s.twist, 4)}°/s, not ${fmt(TWIST_SPIN, 4)}°/s within 1%`);
  return out;
}

export const CAR = 'car';
export const CAR_MASS = 1000;
export const WHEEL_RADIUS = 0.3;
export const WHEEL_REST = 0.3;
export const TRAVEL = 0.2;
export const HZ = 2;
export const K_TOTAL = CAR_MASS * (2 * Math.PI * HZ) ** 2;
export const WHEELS = ['fl', 'fr', 'rl', 'rr'] as const;
export type Wheel = (typeof WHEELS)[number];
export const MOUNT: Record<Wheel, V3> = { fl: [0.8, 0, 1.25], fr: [-0.8, 0, 1.25], rl: [0.8, 0, -1.25], rr: [-0.8, 0, -1.25] };
export const SAG2 = (2 * G) / (2 * Math.PI * HZ) ** 2;
function carBody(pos: V3, rot?: V3): JsonObject {
  const wheel = (w: Wheel): JsonObject => ({
    at: MOUNT[w], radius: WHEEL_RADIUS, suspension: { rest: WHEEL_REST, travel: TRAVEL, hz: HZ, damping_ratio: 0.3 },
    steers: w.startsWith('f'), drives: w.startsWith('r'),
  });
  return {
    kind: 'vehicle', shapes: use('chassis'), mass: CAR_MASS, sleep: false,
    pose: rot ? { pos, rot } : { pos }, vehicle: { wheels: Object.fromEntries(WHEELS.map((w) => [w, wheel(w)])) },
  };
}
const CAR_INPUTS: JsonObject = {
  press: { kind: KIND, targets: [CAR] }, drive: { kind: 'drive', targets: [CAR] }, steer: { kind: 'steer', targets: [CAR] }, brake: { kind: 'brake', targets: [CAR] },
};
const WHEEL_OUTPUTS: JsonObject = Object.fromEntries(WHEELS.map((w) => [`wheel_${w}`, { from: `${CAR}#${w}`, read: 'pose' }]));
export function floorCar(withThrust = true): JsonObject {
  const inputs: JsonObject = { ...CAR_INPUTS };
  if (!withThrust) delete inputs['press'];
  return world({
    contact_materials: { m: { friction: 0.8, restitution: 0, density: 1000 } },
    shapes: { floor: { kind: 'box', half: [200, 0.1, 200] }, chassis: { kind: 'box', half: [0.9, 0.25, 2.0] } },
    bodies: {
      floor: { kind: 'static', shapes: use('floor'), pose: { pos: [0, -0.1, 0] } },
      [CAR]: carBody([0, WHEEL_REST + WHEEL_RADIUS, 0]),
    },
    inputs, outputs: WHEEL_OUTPUTS, checkpoint: { every: 60 },
  });
}
export const WALL_ROT: V3 = [0, 0, -90];
export function wallCar(press: number): JsonObject {
  const sag = press / K_TOTAL;
  return world({
    contact_materials: { m: { friction: 0.8, restitution: 0, density: 1000 } },
    shapes: { wall: { kind: 'box', half: [0.1, 200, 200] }, chassis: { kind: 'box', half: [0.9, 0.25, 2.0] } },
    bodies: {
      wall: { kind: 'static', shapes: use('wall'), pose: { pos: [-0.1, 0, 0] } },
      [CAR]: carBody([WHEEL_REST + WHEEL_RADIUS - sag, 0, 0], WALL_ROT),
    },
    inputs: CAR_INPUTS, outputs: WHEEL_OUTPUTS, checkpoint: { every: 60 },
  });
}
export const pressInto = (force: number): JsonObject[] => [thrust(0, CAR, { force: [0, -force, 0] }), { step: 0, kind: 'brake', target: CAR, data: { force: 10_000 } }];
export const carBake = (w: JsonObject, steps: number, track: JsonObject[]): JsonObject => bake(w, steps, track, [CAR], { frame_rate: `${RATE}/1` });

interface Pose { pos: V3; rot: number[] }
function poseOf(v: JsonValue | undefined, what: string): Pose {
  if (Array.isArray(v) && v.length === 7 && v.every((x) => typeof x === 'number')) {
    const n = v as number[];
    return { pos: [n[0]!, n[1]!, n[2]!], rot: n.slice(3) };
  }
  const o = obj(v, what);
  const pos = arr(o['pos'], `${what}.pos`) as number[];
  return { pos: [pos[0]!, pos[1]!, pos[2]!], rot: arr(o['rot'], `${what}.rot`) as number[] };
}
export function springsAt(reply: JsonObject, step: number, steps: number, what: string): Record<Wheel, number> {
  const chassis = statesOf(reply, CAR, steps + 1, what)[step]!;
  const series = obj(obj(reply['outputs'], `${what}: outputs`)['series'], `${what}: outputs.series`);
  const up = rotate(chassis.rot, [0, 1, 0]);
  const out = {} as Record<Wheel, number>;
  for (const w of WHEELS) {
    const s = arr(series[`wheel_${w}`], `${what}: outputs.series.wheel_${w}`);
    expect(s.length, `${what}: outputs.series.wheel_${w} holds one pose a step and the built one`).toBe(steps + 1);
    const hub = poseOf(s[step], `${what}: wheel_${w}[${step}]`);
    out[w] = dot(sub(add(chassis.pos, rotate(chassis.rot, MOUNT[w])), hub.pos), up);
  }
  return out;
}
export function sagFailures(lengths: Record<Wheel, number>): string[] {
  return WHEELS.flatMap((w) => {
    const sag = WHEEL_REST - lengths[w];
    return near(sag, SAG2, 0.02) ? [] : [`${CAR}#${w}: its spring is ${fmt(sag, 4)} m shorter than its rest length, not 2 × g ÷ (2π × 2)² = ${fmt(SAG2, 4)} m within 2%`];
  });
}
export const HOLD_FROM = RATE;
export const HOLD_STEPS = HOLD_FROM + 5 * RATE;
export function heldFailures(s: readonly State[]): string[] {
  let far = 0;
  let farStep = HOLD_FROM;
  for (let k = HOLD_FROM; k <= HOLD_STEPS; k += 1) {
    const d = size(sub(s[k]!.pos, s[HOLD_FROM]!.pos));
    if (d > far) { far = d; farStep = k; }
  }
  return far < 0.001 ? [] : [`${CAR}: pressed into the wall by 19,620 N it moves ${fmt(far * 1000, 4)} mm in the 5 s from step ${HOLD_FROM} (farthest at step ${farStep}), not less than 1 mm`];
}
export const SLIDE_FROM = RATE;
export const SLIDE_TO = 3 * RATE;
export const slideOf = (s: readonly State[]): number => -(s[SLIDE_TO]!.linear[1] - s[SLIDE_FROM]!.linear[1]) / ((SLIDE_TO - SLIDE_FROM) / RATE);
export const SLIDE = G - (1 * 4905) / CAR_MASS;
export function slideFailures(a: number): string[] {
  return near(a, SLIDE, 0.02) ? [] : [`${CAR}: pressed into the wall by 4,905 N it slides down at ${fmt(a, 4)} m/s², not g − grip × 4,905 ÷ m = ${fmt(SLIDE, 4)} m/s² within 2%`];
}

export const ARENA = 'arena';
export const PUCK = 'puck';
export const PILOT = 'pilot';
export const ARENA_STEPS = 2 * RATE;
export const EVERY = 60;
export const CHECKPOINTS = [60, 120, 180];
export const DRAG = 50;
export const PUSH = 2000;
export const GO_AT = 30;
export const STOP_AT = 150;
export const BOOST: V3 = [0, 0, 1];
export function arenaWorld(): JsonObject {
  return world({
    contact_materials: { m: { friction: 0.8, restitution: 0, density: 1000 } },
    shapes: { floor: { kind: 'box', half: [200, 0.1, 200] }, chassis: { kind: 'box', half: [0.9, 0.25, 2.0] }, ball: { kind: 'sphere', radius: 0.25 } },
    bodies: {
      floor: { kind: 'static', shapes: use('floor'), pose: { pos: [0, -0.1, 0] } },
      [CAR]: carBody([0, WHEEL_REST + WHEEL_RADIUS, 0]),
      [PUCK]: { kind: 'dynamic', shapes: use('ball'), pose: { pos: [10, 2, 0] }, mass: 1, gravity_scale: 0, sleep: false },
    },
    inputs: {
      downforce: { kind: KIND, targets: [CAR], on: { logic: PILOT } },
      boost: { kind: KIND, targets: [PUCK], on: { control: 'go', each: 'entry' }, data: { force: BOOST } },
      coast: { kind: KIND, targets: [PUCK], on: { control: 'stop', each: 'entry' }, data: { force: [0, 0, 0] } },
    },
    outputs: { car_speed: { from: CAR, read: 'speed' } },
    checkpoint: { every: EVERY },
  });
}
const WRITES_AT = 4096;
const FIRES_AT = 4352;
export function pilotProgram(): Program {
  return assemble('pilot_5987', `
(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "fires_at") i32 (i32.const ${FIRES_AT}))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64) (local $v f64)
    (i32.store (i32.const ${WRITES_AT}) (i32.wrap_i64 (local.get $k)))
    (local.set $v (f64.load (i32.const 0)))
    (i32.store (i32.const ${FIRES_AT}) (i32.const 1))
    (f64.store (i32.const ${FIRES_AT + 4}) (f64.const 0))
    (f64.store (i32.const ${FIRES_AT + 12}) (f64.neg (f64.mul (f64.const ${DRAG}) (f64.mul (local.get $v) (local.get $v)))))
    (f64.store (i32.const ${FIRES_AT + 20}) (f64.const ${PUSH}))
    (f64.store (i32.const ${FIRES_AT + 28}) (f64.const 0))
    (f64.store (i32.const ${FIRES_AT + 36}) (f64.const 0))
    (f64.store (i32.const ${FIRES_AT + 44}) (f64.const 0))))`);
}
const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #5987 acceptance tests.' };
export function arenaScene(program: Program): JsonObject {
  return sceneDoc('Thrust from logic and a control', '2s', {
    cam: camera([8, 6, 14], [4, 0.5, 0]),
    marker: markBox([0.2, 0.2, 0.2]),
    [PILOT]: { kind: 'logic@1', params: { program: program.sha, step_rate: 60, reads: [`${ARENA}.${CAR}.speed`], writes: { k: { type: 'i32' } }, fires: { [ARENA]: ['downforce'] } } },
  }, {
    seed: 5987,
    requires: { modules: { scene3d: '^1', logic: '^1', physics: '^1' } },
    controls: {
      go: { kind: 'press', class: 'document', label: 'Go', role: 'button' },
      stop: { kind: 'press', class: 'document', label: 'Stop', role: 'button' },
    },
    worlds: { [ARENA]: arenaWorld() },
    assets: { pilot_program: { sha256: program.sha, license: LICENSE } },
  });
}
export const PRESSES: JsonObject[] = [
  { t: GO_AT * STEP, seq: 0, control: 'go', value: 1, writer: 'you', player: 1 },
  { t: STOP_AT * STEP, seq: 1, control: 'stop', value: 1, writer: 'you', player: 1 },
];
export const arenaBakeCall = (doc: string): JsonObject => ({ call: 'physics_bake', doc, world: ARENA, track: PRESSES });
export const PLAIN_TRACK: JsonObject[] = [
  thrust(0, CAR, { force: [0, 0, PUSH] }),
  thrust(GO_AT, PUCK, { force: BOOST }),
  thrust(STOP_AT, PUCK, { force: [0, 0, 0] }),
];

const HEX16 = /^[0-9a-f]{16}$/;
export function hashes(reply: JsonObject | undefined, count: number, what: string): string[] {
  expect(reply?.['ok'], `${what} answers ok: ${show(reply)}`).toBe(true);
  const h = arr(reply!['step_hashes'], `${what}: step_hashes`);
  expect(h.length, `${what}: step_hashes holds ${count} hashes`).toBe(count);
  return h.map((x, i) => {
    expect(typeof x === 'string' && HEX16.test(x), `${what}: step_hashes[${i}] is 16 hex, got ${show(x)}`).toBe(true);
    return x as string;
  });
}
export function keptOf(reply: JsonObject | undefined, what: string): { hashes: string[]; kept: Kept[] } {
  const h = hashes(reply, ARENA_STEPS + 1, what);
  const kept = arr(reply!['inputs'], `${what}: the entries the bake keeps`).map((v: JsonValue, i) => {
    const o = obj(v, `${what}: inputs[${i}]`);
    return {
      step: o['step'] as number, kind: String(o['kind']), target: String(o['target']), input: String(o['input']), from: String(o['from']),
      written: o['written'] as number, data: obj(o['data'] ?? {}, `${what}: inputs[${i}].data`),
    };
  });
  return { hashes: h, kept };
}
export const firstDiff = (a: readonly string[], b: readonly string[], from = 0): number | null => {
  for (let k = from; k < Math.max(a.length, b.length); k += 1) if (a[k] !== b[k]) return k;
  return null;
};

const FIELDS = ['pos', 'rot', 'linear', 'angular'] as const;
export function seekFailures(straight: { hashes: readonly string[]; bodies: Record<string, State[]> }, sought: JsonObject | undefined, at: number, what: string): string[] {
  if (sought?.['ok'] !== true || !Array.isArray(sought['step_hashes']) || !isObject(sought['bodies'])) return [`${what}: the seek to step ${at} didn't answer {ok, from, step_hashes, bodies}: ${show(sought)}`];
  const from = sought['from'];
  if (from !== at) return [`${what}: the seek to step ${at} restored from step ${show(from)}, not the checkpoint at step ${at}`];
  const sh = sought['step_hashes'] as JsonValue[];
  const last = straight.hashes.length - 1;
  if (sh.length !== last - at + 1) return [`${what}: the seek from step ${at} holds ${sh.length} step hashes, not one for each step from ${at} to ${last}`];
  const i = sh.findIndex((h, j) => h !== straight.hashes[at + j]);
  if (i < 0) return [];
  let field = '';
  for (let j = i; j < sh.length && field === ''; j += 1) {
    for (const [id, states] of Object.entries(straight.bodies)) {
      const got = statesOf(sought, id, sh.length, what)[j]!;
      const want = states[at + j]!;
      const f = FIELDS.find((n) => got[n].some((x, q) => x !== want[n][q]));
      if (f) { field = `${id}'s ${f} is ${show(got[f])} after the seek and ${show(want[f])} straight, at step ${at + j}`; break; }
    }
  }
  return [`${what}: after the seek from the checkpoint at step ${at} the step hash first differs at step ${at + i} (${String(sh[i])} after the seek, ${String(straight.hashes[at + i])} straight); ${field || 'no body\'s pos, rot, linear or angular differs'}`];
}

export function replacedFailures(both: readonly string[], second: readonly string[], step: number, order: string): string[] {
  const k = firstDiff(both, second);
  return k === null ? [] : [`two thrusts on ${PUCK} stamped step ${step} (${order}): the second doesn't replace the first, the step hash at step ${k} differs from the second's alone`];
}

export function namingErrors(reply: JsonObject | undefined, words: string[], what: string): string[] {
  if (reply?.['ok'] !== true || !Array.isArray(reply['issues'])) return [`${what}: check didn't answer {ok, issues}: ${show(reply)}`];
  const errors = reply['issues'].filter(isObject).filter((i) => i['severity'] === 'error');
  if (errors.length === 0) return [`${what} isn't refused at check: ${show(reply['issues'])}`];
  return errors.some((e) => words.every((w) => names(e, w))) ? [] : [`${what} is refused, but no error names ${words.join(' and ')}: ${show(errors)}`];
}
export function errorsIn(reply: JsonObject | undefined): JsonObject[] {
  return reply?.['ok'] === true && Array.isArray(reply['issues']) ? reply['issues'].filter(isObject).filter((i) => i['severity'] === 'error') : [{ what: `no check reply: ${show(reply)}` }];
}

export const STATIC = 'slab';
export const KINEMATIC = 'lift';
export const CHARACTER = 'walker';
export const DISC = 'disc';
export function targetWorld(target: string): JsonObject {
  const bodies: JsonObject = { [BALL]: { kind: 'dynamic', shapes: use('ball'), pose: { pos: [0, 2, 0] }, mass: 1 } };
  if (target === STATIC) bodies[STATIC] = { kind: 'static', shapes: use('slab'), pose: { pos: [0, -1, 0] } };
  if (target === KINEMATIC) bodies[KINEMATIC] = { kind: 'kinematic', shapes: use('slab'), pose: { pos: [5, 0, 0] } };
  if (target === CHARACTER) bodies[CHARACTER] = { kind: 'character', shapes: use('pill'), pose: { pos: [-5, 1.5, 0] } };
  return world({
    contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 } },
    shapes: { ball: { kind: 'sphere', radius: 0.25 }, slab: { kind: 'box', half: [1, 0.1, 1] }, pill: { kind: 'capsule', radius: 0.3, half_height: 0.6 } },
    bodies,
    inputs: { push: { kind: KIND, targets: [target] } },
  });
}
export function flatWorld(): JsonObject {
  return {
    kind: 'physics.world@1', dimensions: 2, step_rate: RATE, substeps: 4, seed: 5987, mode: 'dynamic',
    capacity: { bodies: 8, shapes: 8, joints: 0, contacts: 16, particles: 0 },
    backend: { name: 'rapier2d', version: '=0.36.1' },
    contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 } },
    shapes: { disc: { kind: 'circle', radius: 0.25 } },
    bodies: { [DISC]: { kind: 'dynamic', shapes: use('disc'), pose: { pos: [0, 2] } } },
    inputs: { push: { kind: KIND, targets: [DISC] } },
  };
}

export function thrustEntryFailures(lists: JsonObject[]): string[] {
  const entry = lists.find((e) => e['kind'] === KIND || (typeof e['name'] === 'string' && /(^|[.@:/])thrust$/.test(e['name'])));
  if (!entry) return [`the physics module's row lists no entry for ${KIND}; it lists ${lists.map((e) => String(e['name'])).join(', ') || 'nothing'}`];
  const fields = entry['fields'];
  if (!isObject(fields)) return [`${String(entry['name'])}: it lists no fields: ${show(entry)}`];
  const field = (n: string): string | null => {
    const key = Object.keys(fields).find((k) => k === n || k.endsWith(`.${n}`));
    return key === undefined ? null : String(fields[key]);
  };
  const out: string[] = [];
  const want: [string, RegExp[], string][] = [
    ['force', [/\bN\b/, /=\s*0\b/], 'a vec3 in N, default 0'],
    ['at', [/\bm\b/, /centre of mass/], 'a local point in m, default the centre of mass'],
    ['torque', [/\bN\s*[·⋅*.]?\s*m\b/, /=\s*0\b/], 'a vec3 in N·m, default 0'],
  ];
  for (const [n, res, says] of want) {
    const text = field(n);
    if (text === null) out.push(`${String(entry['name'])}: lists no field ${n}; its fields are ${Object.keys(fields).join(', ')}`);
    else if (!res.every((re) => re.test(text))) out.push(`${String(entry['name'])}: its field ${n} reads ${JSON.stringify(text)}, not ${says}`);
  }
  return out;
}

const made: string[] = [];
let base: { bin: string; error: string } | undefined;
export function useBase(): () => string {
  beforeAll(() => { try { baseBin(); } catch { base = base ?? { bin: '', error: 'the merge base build did not run' }; } }, TIMEOUT);
  afterAll(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); base = undefined; });
  return () => {
    const b = baseBin();
    expect(b.error, 'the merge base\'s deep-physics builds').toBe('');
    return b.bin;
  };
}
function baseBin(): { bin: string; error: string } {
  if (base) return base;
  let sha = '';
  try { sha = execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' }).trim(); } catch (e) { throw Error(`BLOCKED: no merge base with origin/main: ${(e as Error).message}`); }
  const dir = join(TARGET, 'acceptance-5987-base', sha.slice(0, 12));
  const done = join(dir, '.exported');
  if (!existsSync(done)) {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const tar = join(dir, '..', `${sha.slice(0, 12)}.tar`);
    execFileSync('git', ['archive', '--format=tar', '-o', tar, sha], { cwd: REPO });
    execFileSync('tar', ['-xf', tar, '-C', dir]);
    rmSync(tar, { force: true });
    writeFileSync(done, sha);
  }
  const run = spawnSync('cargo', ['build', '--locked', '-p', 'deep-physics-rapier', '--bin', 'deep-physics'], {
    cwd: dir, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, ...CARGO_ENV, CARGO_TARGET_DIR: join(dir, 'target') },
  });
  if (run.error && (run.error as NodeJS.ErrnoException).code === 'ENOENT') throw Error('BLOCKED: cargo isn\'t on this machine');
  const error = run.error ? `cargo could not run: ${run.error.message}` : run.status !== 0 ? `cargo build at the merge base ${sha} failed:\n${(run.stderr ?? '').slice(-3000)}` : '';
  const tmp = mkdtempSync(join(tmpdir(), 'deep-5987-base-'));
  made.push(tmp);
  const bin = join(tmp, 'deep-physics');
  if (error === '') copyFileSync(join(dir, 'target', 'debug', 'deep-physics'), bin);
  base = { bin, error };
  return base;
}
export function onBase(bin: string, calls: JsonObject[]): JsonObject[] {
  return physics(calls, { bin, where: 'the merge base' });
}
