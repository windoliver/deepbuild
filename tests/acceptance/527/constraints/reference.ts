import { rigGlb, type Joint } from '../../5416/reference.ts';
import { positionOf, type Matrix } from '../../1988/glb.ts';

export type V3 = [number, number, number];
export interface Key { t: number; v: V3 }

export const FLICKS = 705_600_000;
export const SPAN_S = 2;
export const SIZE: [number, number] = [160, 120];
export const MM = 1e-6;
export const RAD = 1e-6;
export const AIM_DEG = 0.5;

export const FIGURE: Joint[] = [
  { name: 'chest', parent: null, t: [0, 1.25, 0] },
  { name: 'neck', parent: 'chest', t: [0, 0.25, 0] },
  { name: 'head', parent: 'neck', t: [0, 0.125, 0] },
  { name: 'upper_arm', parent: 'chest', t: [0.25, 0, 0] },
  { name: 'forearm', parent: 'upper_arm', t: [0.375, 0, 0] },
  { name: 'hand', parent: 'forearm', t: [0.1875, -0.25, 0] },
];
export const HAND: Joint[] = [
  { name: 'upper_arm', parent: null, t: [0, 1.25, 0] },
  { name: 'forearm', parent: 'upper_arm', t: [0.375, 0, 0] },
  { name: 'wrist', parent: 'forearm', t: [0.3125, 0, 0] },
  { name: 'finger', parent: 'wrist', t: [0.125, 0, 0] },
];
export const ARM: Joint[] = [
  { name: 'upper_arm', parent: null, t: [0, 1, 0] },
  { name: 'forearm', parent: 'upper_arm', t: [0.375, 0, 0] },
  { name: 'hand', parent: 'forearm', t: [0.1875, -0.25, 0] },
];
export const HOLDER: Joint[] = [{ name: 'hand', parent: null, t: [1, 2, 0] }];

export const glbOf = (joints: Joint[], what: string): Buffer =>
  rigGlb({ joints, table: joints.map((j) => j.name), clip: 'rest', tracks: [{ bone: joints[0]!.name, axis: 'Z', times: [0, 1], deg: [0, 0] }], generator: `deepbuild acceptance 527: ${what}` });

export const restAt = (joints: readonly Joint[], name: string): V3 => {
  const out: V3 = [0, 0, 0];
  for (let j = joints.find((x) => x.name === name); j; j = joints.find((x) => x.name === j!.parent)) j.t.forEach((v, c) => { out[c] = out[c]! + v; });
  return out;
};
export const boneLength = (joints: readonly Joint[], name: string): number => length(joints.find((j) => j.name === name)!.t as V3);

export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: V3): V3 => scale(a, 1 / length(a));
export const angle = (a: V3, b: V3): number => Math.atan2(length(cross(a, b)), dot(a, b));
export const degrees = (r: number): number => (r * 180) / Math.PI;
export const axisOf = (m: Matrix, k: 0 | 1 | 2): V3 => [m[4 * k]!, m[4 * k + 1]!, m[4 * k + 2]!];
export const placeOf = (m: Matrix): V3 => positionOf(m) as V3;

export function pathAt(keys: readonly Key[], t: number): V3 {
  if (t <= keys[0]!.t) return keys[0]!.v;
  const last = keys[keys.length - 1]!;
  if (t >= last.t) return last.v;
  let k = 0;
  while (keys[k + 1]!.t < t) k++;
  const [a, b] = [keys[k]!, keys[k + 1]!];
  const f = (t - a.t) / (b.t - a.t);
  return [0, 1, 2].map((c) => a.v[c]! + (b.v[c]! - a.v[c]!) * f) as V3;
}

export function elbowOf(root: V3, target: V3, pole: V3, l1: number, l2: number): V3 {
  const d = length(sub(target, root));
  const u = unit(sub(target, root));
  const p = sub(pole, root);
  const side = unit(sub(p, scale(u, dot(p, u))));
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  return add(root, add(scale(u, along), scale(side, Math.sqrt(l1 * l1 - along * along))));
}

export const REACH_ROOT: V3 = restAt(FIGURE, 'upper_arm');
export const HEAD: V3 = restAt(FIGURE, 'head');
export const CUP_KEYS: Key[] = [
  { t: 0, v: [0.5, 1, 0.375] },
  { t: 1, v: [0.625, 1.25, 0.25] },
  { t: 2, v: [0.375, 1.125, 0.5] },
];
const POLE_AXIS = unit([0.25, -0.125, 0.375]);
const POLE_E1 = unit(cross(POLE_AXIS, [0, 1, 0]));
const POLE_E2 = cross(POLE_AXIS, POLE_E1);
export const POLE_KEYS: Key[] = Array.from({ length: 9 }, (_, k) => {
  const phi = (k * Math.PI) / 4;
  return { t: k / 4, v: add(REACH_ROOT, add(scale(POLE_AXIS, 0.25), add(scale(POLE_E1, 0.5 * Math.cos(phi)), scale(POLE_E2, 0.5 * Math.sin(phi))))) };
});

export const SWEEP_ROOT: V3 = restAt(ARM, 'upper_arm');
export const SWEEP_TARGET: V3 = add(SWEEP_ROOT, [0.5, 0, 0]);
export const SWEEP_KEYS: Key[] = [
  { t: 0, v: add(SWEEP_ROOT, [0.25, 0.05, 0]) },
  { t: 1, v: add(SWEEP_ROOT, [0.25, -0.0025, 0]) },
];
export const CONE_DEG = 1;
export function inCone(t: number): boolean {
  const a = degrees(angle(sub(pathAt(SWEEP_KEYS, t), SWEEP_ROOT), sub(SWEEP_TARGET, SWEEP_ROOT)));
  return a <= CONE_DEG || a >= 180 - CONE_DEG;
}

export const BALL_KEYS: Key[] = [
  { t: 0, v: [-1, 1.625, 1] },
  { t: 2, v: [1, 1.625, 1] },
];
export const INFLUENCE: { t: number; value: number; interp: 'linear' }[] = [
  { t: 0, value: 1, interp: 'linear' },
  { t: 0.4, value: 1, interp: 'linear' },
  { t: 0.8, value: 0, interp: 'linear' },
  { t: 1.2, value: 0, interp: 'linear' },
  { t: 1.6, value: 1, interp: 'linear' },
];
export const influenceAt = (t: number): number => {
  if (t >= INFLUENCE[INFLUENCE.length - 1]!.t) return INFLUENCE[INFLUENCE.length - 1]!.value;
  let k = 0;
  while (INFLUENCE[k + 1]!.t <= t) k++;
  const [a, b] = [INFLUENCE[k]!, INFLUENCE[k + 1]!];
  return a.value + ((b.value - a.value) * (t - a.t)) / (b.t - a.t);
};

export const CAM_A: V3 = [-2, 1.625, 3];
export const CAM_B: V3 = [2, 1.625, 3];

export const UPPER_DEG_PER_S = 30;
export function forearmWorld(t: number): Matrix {
  const th = (UPPER_DEG_PER_S * t * Math.PI) / 180;
  const root = restAt(HAND, 'upper_arm');
  const l = HAND.find((j) => j.name === 'forearm')!.t[0];
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, root[0] + l * Math.cos(th), root[1] + l * Math.sin(th), root[2], 1];
}
