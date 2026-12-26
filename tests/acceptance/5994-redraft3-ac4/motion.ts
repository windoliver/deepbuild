import { JOINTS } from '../526-redraft-ac15/body.ts';
import { HALF } from '../251/helpers.ts';
import { CAR_SHAPES } from '../5994/car.ts';
import { HERO, arr, num, obj, type JsonObject, type V3 } from '../5994/helpers.ts';
import { jointOf } from './joints.ts';

type Turn = [V3, V3, V3];
interface Bone { at: V3; turn: Turn }
export interface Pose { frame: number; bones: Map<string, Bone>; car: Bone }

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const less = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const times = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const size = (a: V3): number => Math.hypot(...a);
const unit = (a: V3): V3 => times(a, 1 / size(a));
const DEG = 180 / Math.PI;
const within = (turn: Turn, v: V3): V3 => [dot(turn[0], v), dot(turn[1], v), dot(turn[2], v)];

const bindAt = (joint: string): V3 => JOINTS.find((j) => j.name === joint)!.at;
const SIDES = ['l', 'r'] as const;
const TRUNK = ['hips', 'spine', 'chest', 'neck', 'head'];
const LIMBS = SIDES.flatMap((s) => [['thigh', 'shin', 'foot', 'toes'], ['upper_arm', 'forearm', 'hand']].map((names) => names.map((n) => `${n}_${s}`)));
const LINKS = [TRUNK, ...LIMBS].flatMap((chain) => chain.slice(1).map((next, i): [string, string] => [chain[i]!, next]));
const HINGED = SIDES.flatMap((s) => [
  { name: `the ${s === 'l' ? 'left' : 'right'} knee`, over: `thigh_${s}`, bone: `shin_${s}`, end: `foot_${s}` },
  { name: `the ${s === 'l' ? 'left' : 'right'} elbow`, over: `upper_arm_${s}`, bone: `forearm_${s}`, end: `hand_${s}` },
]);

function carTurn(rot: V3): Turn {
  const [a, b, c] = times(rot, 1 / DEG);
  const about = (v: V3): V3 => {
    const x: V3 = [v[0], v[1] * Math.cos(a) - v[2] * Math.sin(a), v[1] * Math.sin(a) + v[2] * Math.cos(a)];
    const y: V3 = [x[0] * Math.cos(b) + x[2] * Math.sin(b), x[1], -x[0] * Math.sin(b) + x[2] * Math.cos(b)];
    return [y[0] * Math.cos(c) - y[1] * Math.sin(c), y[0] * Math.sin(c) + y[1] * Math.cos(c), y[2]];
  };
  return [about([1, 0, 0]), about([0, 1, 0]), about([0, 0, 1])];
}
export function poseIn(frame: JsonObject): Pose {
  const n = num(frame['frame'], 'a frame\'s number');
  const values = obj(frame['values'], `frame ${n}'s values`);
  const read = (path: string, from: number): V3 => [0, 1, 2].map((c) => num(arr(values[path], `frame ${n}: ${path}`)[from + c], `frame ${n}: ${path}[${from + c}]`)) as V3;
  const bones = new Map(JOINTS.map(({ name }): [string, Bone] => {
    const path = `items/${HERO}#${name}/world`;
    return [name, { at: read(path, 12), turn: [read(path, 0), read(path, 4), read(path, 8)] }];
  }));
  return { frame: n, bones, car: { at: read('items/car/at/pos', 0), turn: carTurn(read('items/car/at/rot', 0)) } };
}

export function foldOf(pose: Pose, over: string, bone: string, end: string): { fold: number; aside: number } {
  const { range } = jointOf(bone);
  if (!('hinge' in range)) throw Error(`${bone} has no hinge`);
  const straight = unit(less(bindAt(end), bindAt(bone)));
  const axis = unit(cross(straight, range.hinge.toward));
  const now = within(pose.bones.get(over)!.turn, unit(less(pose.bones.get(end)!.at, pose.bones.get(bone)!.at)));
  return { fold: Math.atan2(dot(now, cross(axis, straight)), dot(now, straight)) * DEG, aside: Math.asin(Math.max(-1, Math.min(1, dot(now, axis)))) * DEG };
}

type Plane = { out: V3; at: V3 };
const boxPlanes = ([x, y, z]: V3, up: number): Plane[] => ([[x, 0, 0], [-x, 0, 0], [0, y, 0], [0, -y, 0], [0, 0, z], [0, 0, -z]] as V3[]).map((p) => ({ out: unit(p), at: add(p, [0, up, 0]) }));
const cabin = arr(obj(CAR_SHAPES['cabin'], 'cabin')['points'], 'the cabin\'s points') as unknown as V3[];
const middle = times(cabin.reduce(add), 1 / cabin.length);
const CABIN = [[0, 1, 5], [1, 2, 6], [2, 3, 7], [3, 0, 4], [4, 5, 6], [0, 1, 2]].map(([a, b, c]): Plane => {
  const out = unit(cross(less(cabin[b!]!, cabin[a!]!), less(cabin[c!]!, cabin[a!]!)));
  return { out: dot(out, less(cabin[a!]!, middle)) < 0 ? times(out, -1) : out, at: cabin[a!]! };
});
const SILL = -0.43;
const BODY = boxPlanes([HALF[0], (HALF[1] - SILL) / 2, HALF[2]], (HALF[1] + SILL) / 2);
const inCar = (pose: Pose, p: V3): V3 => within(pose.car.turn, less(p, pose.car.at));
const depthIn = (solid: Plane[], p: V3): number => Math.min(...solid.map(({ out, at }) => dot(out, less(at, p))));
const deepest = (pose: Pose): { depth: number; name: string } => LINKS.flatMap(([a, b]) => [0, 0.25, 0.5, 0.75, 1].map((s) => {
  const p = inCar(pose, add(times(pose.bones.get(a)!.at, 1 - s), times(pose.bones.get(b)!.at, s)));
  return { depth: Math.max(depthIn(BODY, p), depthIn(CABIN, p)), name: `${a} to ${b}` };
})).reduce((most, p) => (p.depth > most.depth ? p : most));

const fromHips = (pose: Pose, joint: string): V3 => less(pose.bones.get(joint)!.at, pose.bones.get('hips')!.at);
const ENDS = LIMBS.flat();
const farthest = (gaps: { name: string; gap: number }[]): { name: string; gap: number } => gaps.reduce((most, g) => (g.gap > most.gap ? g : most));
const whip = (a: Pose, b: Pose) => farthest(ENDS.map((name) => ({ name, gap: size(less(fromHips(b, name), fromHips(a, name))) })));
const jerk = (a: Pose, b: Pose, c: Pose) => farthest(ENDS.map((name) => ({ name, gap: size(add(less(fromHips(c, name), times(fromHips(b, name), 2)), fromHips(a, name))) })));
const neckBend = (pose: Pose): number => Math.acos(Math.max(-1, Math.min(1, dot(pose.bones.get('chest')!.turn[1], pose.bones.get('head')!.turn[1])))) * DEG;

const feetUp = (pose: Pose): number => Math.min(...SIDES.flatMap((s) => [`foot_${s}`, `toes_${s}`]).map((j) => pose.bones.get(j)!.at[1]));
const lowest = (pose: Pose): number => Math.min(...[...pose.bones.values()].map((b) => b.at[1]));
export function lying(pose: Pose): boolean {
  const [hips, chest] = ['hips', 'chest'].map((j) => inCar(pose, pose.bones.get(j)!.at));
  const on = ([x, y, z]: V3): boolean => Math.abs(x) < HALF[0] + 0.1 && y > HALF[1] && y < HALF[1] + LIMITS.rides && z > -HALF[2] && z < HALF[2] + 0.15;
  return feetUp(pose) > LIMITS.feetUp && (on(hips!) || on(chest!));
}

export const LIMITS = { aside: 20, back: -12, over: 155, depth: 0.06, under: -0.05, whip: 0.6, jerk: 0.55, neck: 85, feetUp: 0.1, rides: 0.45, ridesFor: 5, top: 2.2 } as const;

const MOVED = 0.02;
export function knockOf(poses: Pose[]): number {
  const stood = poses[0]!;
  const k = poses.findIndex((p) => [...p.bones].some(([name, b]) => size(less(b.at, stood.bones.get(name)!.at)) > MOVED));
  return k < 0 ? poses.length : k;
}

export function broken(poses: Pose[]): string[] {
  const k = knockOf(poses);
  if (k < 2 || k > poses.length - 10) return [`the person first moves at frame ${k} of ${poses.length}: no knock to judge`];
  const faults: string[] = [];
  const say = (p: Pose, bad: boolean, what: string): void => { if (bad) faults.push(`frame ${p.frame}: ${what}`); };
  poses.slice(k).forEach((p, i) => {
    for (const h of HINGED) {
      const { fold, aside } = foldOf(p, h.over, h.bone, h.end);
      say(p, Math.abs(aside) > LIMITS.aside, `${h.name} is bent ${aside.toFixed(0)}° sideways, over ${LIMITS.aside}°`);
      say(p, fold < LIMITS.back, `${h.name} is bent ${(-fold).toFixed(0)}° the wrong way, over ${-LIMITS.back}°`);
      say(p, fold > LIMITS.over, `${h.name} is folded ${fold.toFixed(0)}°, over ${LIMITS.over}°`);
    }
    const inside = deepest(p);
    say(p, inside.depth > LIMITS.depth, `the person's ${inside.name} is ${(inside.depth * 100).toFixed(0)} cm inside the car, over ${LIMITS.depth * 100} cm`);
    say(p, lowest(p) < LIMITS.under, `the person is ${(-lowest(p) * 100).toFixed(0)} cm under the road`);
    say(p, neckBend(p) > LIMITS.neck, `the head is turned ${neckBend(p).toFixed(0)}° from the chest, over ${LIMITS.neck}°`);
    const [one, two] = [poses[k + i - 1]!, poses[k + i - 2]!];
    const moved = whip(one, p), turned = jerk(two, one, p);
    say(p, moved.gap > LIMITS.whip, `${moved.name} jumps ${moved.gap.toFixed(2)} m against the hips in one frame, over ${LIMITS.whip} m`);
    say(p, i > 1 && turned.gap > LIMITS.jerk, `${turned.name} changes its way by ${turned.gap.toFixed(2)} m in one frame, over ${LIMITS.jerk} m`);
  });
  const { rides, top } = measured(poses);
  if (rides < LIMITS.ridesFor) faults.push(`the person's weight is on the car's front with both feet off the road for ${rides} frames, under ${LIMITS.ridesFor}: they are not swept off their feet onto it`);
  if (top > LIMITS.top) faults.push(`the person is thrown ${top.toFixed(2)} m up, over ${LIMITS.top} m`);
  return faults;
}

export function measured(poses: Pose[]) {
  const k = knockOf(poses);
  const after = poses.slice(k);
  const folds = after.flatMap((p) => HINGED.map((h) => foldOf(p, h.over, h.bone, h.end)));
  return {
    knock: k, aside: Math.max(...folds.map((f) => Math.abs(f.aside))), back: Math.min(...folds.map((f) => f.fold)), over: Math.max(...folds.map((f) => f.fold)),
    depth: Math.max(...after.map((p) => deepest(p).depth)), under: Math.min(...after.map(lowest)), neck: Math.max(...after.map(neckBend)),
    whip: Math.max(...after.map((p, i) => whip(poses[k + i - 1]!, p).gap)), jerk: Math.max(...after.slice(2).map((p, i) => jerk(after[i]!, after[i + 1]!, p).gap)),
    rides: after.filter(lying).length, top: Math.max(...after.flatMap((p) => ['hips', 'chest', 'head'].map((j) => p.bones.get(j)!.at[1]))),
  };
}
export const spoken = (poses: Pose[]): string => Object.entries(measured(poses)).map(([name, n]) => `${name} ${Number(n).toFixed(Number.isInteger(n) ? 0 : 2)}`).join(', ');
