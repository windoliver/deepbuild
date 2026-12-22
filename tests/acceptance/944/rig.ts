import {
  applyPoint, boxVerts, buildGlb, channelsOf, invertAffine, merge, multiply, nodeIndex, quat, readGlb, trs, worldsAt,
  type Matrix, type NodeSpec, type Q, type Track, type V3, type Vert,
} from '../526/evaluation/rig.ts';

export type { Matrix, Q, V3 };
export { quat };

const X: V3 = [1, 0, 0];
const Y: V3 = [0, 1, 0];
const Z: V3 = [0, 0, 1];

export interface Bone { name: string; parent: string | null; t: V3; r?: Q; radius: number; length?: number; swing: number; twist: [number, number] }

const arm = (s: 'l' | 'r', x: 1 | -1): Bone[] => [
  { name: `upper_arm_${s}`, parent: 'chest', t: [0.2 * x, 0.18, 0], radius: 0.045, swing: 80, twist: [-45, 45] },
  { name: `forearm_${s}`, parent: `upper_arm_${s}`, t: [0.28 * x, 0, 0], r: quat(Z, -90 * x), radius: 0.04, length: 0.24, swing: 70, twist: [-30, 30] },
];
const leg = (s: 'l' | 'r', x: 1 | -1): Bone[] => [
  { name: `thigh_${s}`, parent: 'pelvis', t: [0.1 * x, -0.06, 0], radius: 0.06, swing: 70, twist: [-30, 30] },
  { name: `shin_${s}`, parent: `thigh_${s}`, t: [0, -0.42, 0], radius: 0.05, swing: 60, twist: [-10, 10] },
  { name: `foot_${s}`, parent: `shin_${s}`, t: [0, -0.42, 0], r: quat(X, 90), radius: 0.04, length: 0.12, swing: 30, twist: [-10, 10] },
];
export const SKELETON: Bone[] = [
  { name: 'pelvis', parent: null, t: [0, 1, 0], radius: 0.09, swing: 10, twist: [-10, 10] },
  { name: 'spine', parent: 'pelvis', t: [0, 0.14, 0], radius: 0.08, swing: 30, twist: [-20, 20] },
  { name: 'chest', parent: 'spine', t: [0, 0.2, 0], radius: 0.085, swing: 30, twist: [-20, 20] },
  { name: 'neck', parent: 'chest', t: [0, 0.22, 0], radius: 0.04, swing: 40, twist: [-15, 15] },
  { name: 'head', parent: 'neck', t: [0, 0.2, 0], radius: 0.08, length: 0.12, swing: 30, twist: [-30, 30] },
  ...arm('l', 1), ...arm('r', -1), ...leg('l', 1), ...leg('r', -1),
];
export const BONES = SKELETON.map((b) => b.name);
export const JOINED = SKELETON.filter((b) => b.parent !== null);

export const STICK: Bone[] = [
  { name: 'base', parent: null, t: [0, 1, 0], radius: 0.05, swing: 10, twist: [-10, 10] },
  { name: 'arm', parent: 'base', t: [0, 0.3, 0], radius: 0.04, length: 0.4, swing: 60, twist: [-30, 30] },
];

const nodesOf = (bones: Bone[]): NodeSpec[] => bones.map((b) => ({ name: b.name, ...(b.parent ? { parent: b.parent } : {}), t: b.t, ...(b.r ? { r: b.r } : {}) }));
const headOf = (m: Matrix): V3 => [m[12]!, m[13]!, m[14]!];
const unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
const along = (p: V3, d: V3, l: number): V3 => [p[0] + d[0] * l, p[1] + d[1] * l, p[2] + d[2] * l];

function restWorlds(bones: Bone[]): Map<string, Matrix> {
  const out = new Map<string, Matrix>();
  for (const b of bones) out.set(b.name, multiply(b.parent ? out.get(b.parent)! : trs([0, 0, 0], [0, 0, 0, 1], [1, 1, 1]), trs(b.t, b.r ?? [0, 0, 0, 1], [1, 1, 1])));
  return out;
}
export function bindDirection(bones: Bone[], bone: string): V3 {
  const rest = restWorlds(bones);
  const child = bones.find((b) => b.parent === bone);
  const m = rest.get(bone)!;
  if (!child) return unit([m[4]!, m[5]!, m[6]!]);
  const [h, c] = [headOf(m), headOf(rest.get(child.name)!)];
  return unit([c[0] - h[0], c[1] - h[1], c[2] - h[2]]);
}
export function lengthOf(bones: Bone[], bone: string): number {
  const b = bones.find((x) => x.name === bone)!;
  const child = bones.find((x) => x.parent === bone);
  return b.length ?? (child ? Math.hypot(...child.t) : 0);
}

export interface Rig { bones: Bone[]; glb: Buffer }
export function posedAt(rig: Rig, clip: string | null, t: number, at: V3): Map<string, Matrix> {
  const g = readGlb(rig.glb);
  const worlds = worldsAt(g, clip ? channelsOf(g, clip) : [], t);
  const item = trs(at, [0, 0, 0, 1], [1, 1, 1]);
  return new Map(rig.bones.map((b) => [b.name, multiply(item, worlds.get(nodeIndex(g, b.name))!)]));
}
export function centreAt(rig: Rig, bone: string, bind: Map<string, Matrix>, posed: Map<string, Matrix>): V3 {
  const centre = along(headOf(bind.get(bone)!), bindDirection(rig.bones, bone), lengthOf(rig.bones, bone) / 2);
  return applyPoint(multiply(posed.get(bone)!, invertAffine(bind.get(bone)!)), centre);
}

function mesh(bones: Bone[]): { verts: Vert[]; tris: number[] } {
  const rest = restWorlds(bones);
  return merge(...bones.map((b) => {
    const head = headOf(rest.get(b.name)!);
    const tail = along(head, bindDirection(bones, b.name), lengthOf(bones, b.name));
    const lo = [0, 1, 2].map((k) => Math.min(head[k]!, tail[k]!) - b.radius) as V3;
    const hi = [0, 1, 2].map((k) => Math.max(head[k]!, tail[k]!) + b.radius) as V3;
    return boxVerts(lo, hi, () => [[b.name, 1]]);
  }));
}

const KEYS = Array.from({ length: 141 }, (_, i) => i * 0.05);
interface Gait { period: number; speed: number; height: number; bob: number; lean: number; hips: number; thigh: number; knee: [number, number]; arm: number; swing: number; elbow: [number, number] }
const WALK: Gait = { period: 1, speed: 1.4, height: 1, bob: 0.02, lean: 0, hips: 5, thigh: 25, knee: [20, 15], arm: -65, swing: 15, elbow: [15, 10] };
const RUN: Gait = { period: 0.7, speed: 4, height: 1.02, bob: 0.03, lean: 8, hips: 8, thigh: 35, knee: [30, 25], arm: -65, swing: 25, elbow: [40, 20] };
export const RUN_SPEED = RUN.speed;

const qmul = (a: readonly number[], b: readonly number[]): Q => [
  a[3]! * b[0]! + a[0]! * b[3]! + a[1]! * b[2]! - a[2]! * b[1]!,
  a[3]! * b[1]! - a[0]! * b[2]! + a[1]! * b[3]! + a[2]! * b[0]!,
  a[3]! * b[2]! + a[0]! * b[1]! - a[1]! * b[0]! + a[2]! * b[3]!,
  a[3]! * b[3]! - a[0]! * b[0]! - a[1]! * b[1]! - a[2]! * b[2]!,
];
function gaitRotation(g: Gait, bone: Bone, t: number): Q {
  const phase = (2 * Math.PI * t) / g.period;
  const s = bone.name.endsWith('_r') ? -1 : 1;
  const sin = Math.sin(phase) * s;
  const rest = bone.r ?? [0, 0, 0, 1];
  if (bone.name === 'pelvis') return qmul(quat(Y, g.hips * Math.sin(phase)), quat(X, g.lean));
  if (bone.name === 'spine') return quat(Y, -0.8 * g.hips * Math.sin(phase));
  if (bone.name === 'chest') return quat(X, 3 + 2 * Math.cos(2 * phase));
  if (bone.name === 'neck') return quat(Y, 3 * Math.sin(phase));
  if (bone.name === 'head') return quat(X, 4 * Math.sin(2 * phase));
  if (bone.name.startsWith('upper_arm')) return qmul(quat(X, -g.swing * sin), quat(Z, g.arm * s));
  if (bone.name.startsWith('forearm')) return qmul(rest, quat(X, g.elbow[0] + g.elbow[1] * sin));
  if (bone.name.startsWith('thigh')) return quat(X, -g.thigh * sin);
  if (bone.name.startsWith('shin')) return quat(X, g.knee[0] + g.knee[1] * Math.cos(phase) * s);
  return qmul(rest, quat(X, 10 * sin));
}
function gaitTracks(g: Gait): Track[] {
  const travel: Track = { node: 'pelvis', path: 'translation', times: KEYS, values: KEYS.map((t) => [0, g.height + g.bob * Math.cos((4 * Math.PI * t) / g.period), g.speed * t]) };
  return [travel, ...SKELETON.map((b): Track => ({ node: b.name, path: 'rotation', times: KEYS, values: KEYS.map((t) => gaitRotation(g, b, t)) }))];
}

export const DROP_START = 30;
const neckTurn: Track = { node: 'neck', path: 'rotation', times: [0, (DROP_START - 1) / 60, DROP_START / 60, 1], values: [-4, -4, 0, 0].map((d) => quat(Y, d)) };

export const CHARACTER: Rig = {
  bones: SKELETON,
  glb: buildGlb({ nodes: nodesOf(SKELETON), joints: BONES, ...mesh(SKELETON), animations: { walk: gaitTracks(WALK), run: gaitTracks(RUN), neck_turn: [neckTurn] } }),
};

export const DRIVE_START = 120;
export const TURN_DEG = 30;
const turn: Track = { node: 'arm', path: 'rotation', interpolation: 'STEP', times: [0, (DRIVE_START + 0.5) / 120], values: [quat(Z, TURN_DEG), quat(Z, 0)] };
export const STICK_RIG: Rig = { bones: STICK, glb: buildGlb({ nodes: nodesOf(STICK), joints: STICK.map((b) => b.name), ...mesh(STICK), animations: { turn: [turn] } }) };
