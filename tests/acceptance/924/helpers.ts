import { expect } from 'vitest';
import {
  CAPSULE, HALF_TALL, HERO, OFFSET, arr, bool, characterWorld, heroInputs, num, obj, physics, show, slab, standing, use, vec3,
  type JsonObject, type JsonValue, type Planted, type Vec3,
} from '../182/helpers.ts';

export { DT, G, HALF_TALL, HERO, OFFSET, TIMEOUT, caught, discreteHeights, entry, jump, none, prebuild, show, standing, useTemp, walk } from '../182/helpers.ts';
export type { JsonObject, JsonValue, Vec3 };

export const AC = {
  1: '#924.26d4e749', 2: '#924.8e33ed4e', 3: '#924.dd92c8e2', 4: '#924.d9925a8f', 5: '#924.7ecbbcee', 6: '#924.c0dc7d06', 7: '#924.ffe1ad8b',
} as const;

export const PLANTS = {
  noCarry: 'platform_no_carry',
  carryAfterMove: 'platform_carry_after_move',
  leaveAddsOnce: 'platform_leave_adds_once',
  checkpointDropsStandsOn: 'checkpoint_drops_stands_on',
  tangentialCarry: 'platform_carry_by_tangential_velocity',
} as const;
export type Plant = (typeof PLANTS)[keyof typeof PLANTS];

export const LAB = 'lab';
export const LIFT = 'lift';
export const FERRY = 'ferry';
export const DISK = 'disk';
export const PLATE_HALF_Y = 0.1;
export type OnLeave = 'keep' | 'add_velocity' | 'add_upward';
export type Quat = [number, number, number, number];
export type Key = [number, Vec3];

export interface Mover { id: string; shape: JsonObject; at: Vec3; keys: Key[]; turns?: Key[] }
export const plate = (id: string, half: [number, number], at: Vec3, keys: Key[]): Mover =>
  ({ id, shape: { kind: 'box', half: [half[0], PLATE_HALF_Y, half[1]] }, at, keys });
export const disk = (radius: number, at: Vec3, turns: Key[]): Mover =>
  ({ id: DISK, shape: { kind: 'cylinder', half_height: PLATE_HALF_Y, radius }, at, keys: [], turns });

export function rider(pos: Vec3, onLeave?: OnLeave): JsonObject {
  return { kind: 'character', shapes: [use('capsule')], pose: { pos }, character: onLeave ? { platform: { carry: true, on_leave: onLeave } } : {} };
}
export const onPlate = (x: number, z = 0, top = 0): Vec3 => [x, standing(top), z];

const keysOf = (keys: Key[]): JsonObject => Object.fromEntries(keys.map(([t, v], i) => [`k${i}`, { t: `${t}s`, value: v, interp: i === keys.length - 1 ? 'hold' : 'linear' }]));

export function platformScene(hero: JsonObject, movers: Mover[]): JsonObject {
  const shapes: JsonObject = { capsule: CAPSULE };
  const bodies: Record<string, JsonObject> = { [HERO]: hero };
  const items: JsonObject = { cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 8, 20], target: [0, 0, 0], fov: 40 } } };
  const channels: JsonObject = {};
  for (const m of movers) {
    shapes[`${m.id}_shape`] = m.shape;
    const follow = m.turns ? `items/${m.id}/at` : `items/${m.id}/at/pos`;
    bodies[m.id] = { kind: 'kinematic', shapes: [use(`${m.id}_shape`)], pose: { pos: m.at }, follow };
    items[m.id] = { kind: 'mark.box@1', params: { size: [1, 0.2, 1] }, at: { pos: m.at, rot: [0, 0, 0] } };
    if (m.keys.length) channels[`${m.id}_pos`] = { target: `items/${m.id}/at/pos`, type: 'vec3', keys: keysOf(m.keys) };
    if (m.turns) channels[`${m.id}_rot`] = { target: `items/${m.id}/at/rot`, type: 'vec3', keys: keysOf(m.turns) };
  }
  const lab = characterWorld({ statics: { below: slab(-40, 40, -31, -30, 40) }, movers: bodies, shapes, inputs: heroInputs() });
  let order = 0;
  const named: JsonObject = {};
  for (const [id, item] of Object.entries(items)) named[id] = { id, name: id, order: `a${String(order++).padStart(3, '0')}`, ...(item as JsonObject) };
  return {
    format: 1, profile: 'scene', title: 'Platforms', description: 'Platforms: a #924 acceptance fixture.', size: [640, 360], camera: 'cam',
    transport: { span: '20s', frame_rate: [60, 1] }, requires: { modules: { scene3d: '^1' } }, channels, worlds: { [LAB]: lab }, items: named,
  };
}

export const sceneBake = (scene: JsonObject, steps: number, track: JsonObject[], extra: JsonObject = {}): JsonObject =>
  ({ call: 'bake', scene, world: LAB, steps, track, read: [HERO, ...Object.keys(obj((obj(scene['worlds'], 'worlds')[LAB] as JsonObject)['bodies'], 'bodies')).filter((b) => b !== HERO)], ...extra });

export function run(calls: JsonObject[], plant?: Plant): JsonObject[] {
  return physics(calls, plant ? { planted: plant as unknown as Planted } : {});
}

export interface Pose { pos: Vec3; rot: Quat }
export interface Rider extends Pose { grounded: boolean; vertical: number; wants: Vec3; standsOn: JsonValue; carried: JsonValue }

export function posesOf(reply: JsonObject, id: string, what: string): Pose[] {
  expect(reply['ok'], `${what} ran: ${show(reply)}`).toBe(true);
  return arr(obj(reply['bodies'], `${what}: bodies`)[id], `${what}: bodies.${id}`).map((v, k) => {
    const s = obj(v, `${what}: bodies.${id}[${k}]`);
    return { pos: vec3(s['pos'], `${what}: bodies.${id}[${k}].pos`), rot: arr(s['rot'], `${what}: bodies.${id}[${k}].rot`).map((x) => num(x, 'rot')) as Quat };
  });
}
export function ridersOf(reply: JsonObject, what: string): Rider[] {
  const poses = posesOf(reply, HERO, what);
  const series = arr(obj(reply['bodies'], `${what}: bodies`)[HERO], `${what}: bodies.${HERO}`);
  return poses.map((p, k) => {
    const c = obj(obj(series[k], `${what}: state ${k}`)['character'], `${what}: state ${k}.character`);
    expect('stands_on' in c && 'carried' in c, `${what}: state ${k}.character holds stands_on and carried: ${show(c)}`).toBe(true);
    return {
      ...p, grounded: bool(c['grounded'], `${what}: state ${k}.grounded`), vertical: num(c['vertical'], `${what}: state ${k}.vertical`),
      wants: vec3(c['wants'], `${what}: state ${k}.wants`), standsOn: c['stands_on'] ?? null, carried: c['carried'] ?? null,
    };
  });
}
export const lowest = (p: Pose): number => p.pos[1] - HALF_TALL;
export const topOf = (p: Pose): number => p.pos[1] + PLATE_HALF_Y;
export const across = (p: Pose): number => Math.hypot(p.pos[0], p.pos[2]);
export const yawOf = (q: Quat): number => (2 * Math.atan2(q[1], q[3]) * 180) / Math.PI;
export function turnBetween(a: Quat, b: Quat): number {
  const dot = Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]));
  return (2 * Math.acos(dot) * 180) / Math.PI;
}

export function firstAirborne(rs: Rider[]): number {
  return rs.findIndex((r, k) => k >= 1 && !r.grounded);
}
export function groundedThroughout(rs: Rider[], what: string): string[] {
  const k = firstAirborne(rs);
  return k < 0 ? [] : [`${what}: it first reads airborne at step ${k}, at x ${rs[k]!.pos[0].toFixed(4)}`];
}
export function sunkBelowTop(rs: Rider[], plates: Pose[], what: string): string[] {
  for (let k = 1; k < rs.length; k++) {
    const under = topOf(plates[k]!) + OFFSET - lowest(rs[k]!);
    if (under > 0.001) return [`${what}: at step ${k} its lowest point lies ${(under * 1000).toFixed(2)} mm below the platform's top plus its offset`];
  }
  return [];
}
export function landingAfter(rs: Rider[], from: number): number {
  const up = rs.findIndex((r, k) => k > from && !r.grounded);
  return up < 0 ? -1 : rs.findIndex((r, k) => k > up && r.grounded);
}
export function landedBehind(rs: Rider[], plates: Pose[], takeOff: number, want: number, within: number, what: string): string[] {
  const land = landingAfter(rs, takeOff);
  if (land < 0) return [`${what}: it never lands after the take-off at step ${takeOff}`];
  const behind = (rs[takeOff]!.pos[0] - plates[takeOff]!.pos[0]) - (rs[land]!.pos[0] - plates[land]!.pos[0]);
  return Math.abs(behind - want) <= within ? [] : [`${what}: it lands at step ${land}, ${behind.toFixed(4)} m behind its take-off point in the platform's frame, not ${want} m within ${within * 100} cm`];
}
export function peakAbove(rs: Rider[], takeOff: number): number {
  const land = landingAfter(rs, takeOff);
  return Math.max(...rs.slice(takeOff + 1, land < 0 ? rs.length : land + 1).map(lowest)) - lowest(rs[takeOff]!);
}

export function offTheRadius(rs: Rider[], want: number, within: number, what: string): string[] {
  const k = rs.findIndex((r, j) => j >= 1 && Math.abs(across(r) - want) > within);
  return k < 0 ? [] : [`${what}: at step ${k} it stands ${across(rs[k]!).toFixed(4)} m from the axis, more than ${within * 100} cm from ${want} m`];
}

const fieldsOf = (r: Rider): [string, JsonValue][] => [
  ['pos', r.pos], ['rot', r.rot], ['vertical', r.vertical], ['grounded', r.grounded], ['wants', r.wants], ['stands_on', r.standsOn], ['carried', r.carried],
];
export function seekDiffers(straight: Rider[], hashes: string[], from: number, seek: JsonObject, steps: number): string[] {
  if (seek['from'] !== from) return [`the seek to checkpoint ${from} restored ${show(seek['from'])}, not ${from}`];
  const got = ridersOf(seek, `the seek from ${from}`);
  const seekHashes = arr(seek['step_hashes'], `the seek from ${from}: step_hashes`);
  for (let j = 0; j < got.length; j++) {
    const k = from + j;
    const want = fieldsOf(straight[k]!);
    const have = fieldsOf(got[j]!);
    const f = want.findIndex(([, v], n) => JSON.stringify(v) !== JSON.stringify(have[n]![1]));
    if (f >= 0) return [`the seek from checkpoint ${from} first differs at step ${k}, field ${want[f]![0]} (straight ${show(want[f]![1])}, seek ${show(have[f]![1])})`];
    if (seekHashes[j] !== hashes[k]) return [`the seek from checkpoint ${from} first differs at step ${k}, field step_hash`];
  }
  return got.length === steps - from + 1 ? [] : [`the seek from checkpoint ${from} answers ${got.length} states, not ${steps - from + 1}`];
}
export const checkpointsOf = (reply: JsonObject): number[] =>
  arr(reply['checkpoints'], 'the bake\'s checkpoints').map((c, i) => num(obj(c, `checkpoints[${i}]`)['step'], `checkpoints[${i}].step`));
export const hashesOf = (reply: JsonObject): string[] => arr(reply['step_hashes'], 'step_hashes').map(String);
