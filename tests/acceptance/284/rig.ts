import { boxVerts, buildGlb, invertAffine, merge, quat, type NodeSpec, type Q, type Track, type V3, type Vert } from '../526/evaluation/rig.ts';
import { IDENTITY, multiply, trs, type Matrix } from '../1988/glb.ts';

export type { Matrix, Q, V3 };
export { quat };

const X: V3 = [1, 0, 0];
const Y: V3 = [0, 1, 0];
const Z: V3 = [0, 0, 1];
export const AXIS = { X, Y, Z } as const;

const SIDES = [['l', 1], ['r', -1]] as const;
const FINGERS: [string, V3][] = [['thumb', [0.03, -0.01, 0.04]], ['index', [0.09, 0, 0.03]], ['middle', [0.095, 0, 0.01]], ['ring', [0.09, 0, -0.01]], ['little', [0.08, 0, -0.03]]];

function skeleton(): NodeSpec[] {
  const out: NodeSpec[] = [];
  const add = (name: string, parent: string | null, t: V3): void => { out.push({ name, ...(parent ? { parent } : {}), t }); };
  add('hips', null, [0, 0.95, 0]);
  add('spine', 'hips', [0, 0.12, 0]);
  add('chest', 'spine', [0, 0.15, 0]);
  add('upper_chest', 'chest', [0, 0.12, 0]);
  add('neck', 'upper_chest', [0, 0.1, 0]);
  add('head', 'neck', [0, 0.1, 0]);
  add('jaw', 'head', [0, 0.02, 0.06]);
  for (const [s, x] of SIDES) add(`eye_${s}`, 'head', [0.03 * x, 0.07, 0.08]);
  for (const [s, x] of SIDES) {
    add(`shoulder_${s}`, 'upper_chest', [0.04 * x, 0.06, 0]);
    add(`upper_arm_${s}`, `shoulder_${s}`, [0.12 * x, 0, 0]);
    add(`lower_arm_${s}`, `upper_arm_${s}`, [0.27 * x, 0, 0]);
    add(`hand_${s}`, `lower_arm_${s}`, [0.25 * x, 0, 0]);
    for (const [f, t] of FINGERS) {
      add(`${f}_1_${s}`, `hand_${s}`, [t[0] * x, t[1], t[2]]);
      add(`${f}_2_${s}`, `${f}_1_${s}`, [0.03 * x, 0, 0]);
      add(`${f}_3_${s}`, `${f}_2_${s}`, [0.025 * x, 0, 0]);
    }
  }
  for (const [s, x] of SIDES) {
    add(`upper_leg_${s}`, 'hips', [0.1 * x, -0.05, 0]);
    add(`lower_leg_${s}`, `upper_leg_${s}`, [0, -0.44, 0]);
    add(`foot_${s}`, `lower_leg_${s}`, [0, -0.44, 0.03]);
    add(`toes_${s}`, `foot_${s}`, [0, -0.01, 0.12]);
  }
  for (let i = 0; i < 4; i++) for (let j = 1; j <= 4; j++) add(`hair_${i}_${j}`, j === 1 ? 'head' : `hair_${i}_${j - 1}`, j === 1 ? [-0.06 + 0.04 * i, 0.1, -0.08] : [0, -0.05, -0.02]);
  for (let i = 0; i < 3; i++) for (let j = 1; j <= 4; j++) add(`cape_${i}_${j}`, j === 1 ? 'upper_chest' : `cape_${i}_${j - 1}`, j === 1 ? [-0.12 + 0.12 * i, 0.04, -0.1] : [0, -0.15, -0.01]);
  for (const [s, x] of SIDES) {
    add(`holster_${s}_1`, 'hips', [0.16 * x, -0.05, 0]);
    add(`holster_${s}_2`, `holster_${s}_1`, [0, -0.12, 0]);
  }
  return out;
}

export const SKELETON = skeleton();
export const BONES = SKELETON.map((n) => n.name);
export const JOINT_ORDER = [...BONES].reverse();
const PARENT = new Map(SKELETON.map((n) => [n.name, n.parent ?? null]));
const REST = new Map(SKELETON.map((n) => [n.name, n.t ?? ([0, 0, 0] as V3)]));
export const parentOf = (bone: string): string | null => PARENT.get(bone) ?? null;

function restPositions(): Map<string, V3> {
  const out = new Map<string, V3>();
  const at = (b: string): V3 => {
    const known = out.get(b);
    if (known) return known;
    const p = parentOf(b);
    const base = p ? at(p) : ([0, 0, 0] as V3);
    const t = REST.get(b)!;
    const v: V3 = [base[0] + t[0], base[1] + t[1], base[2] + t[2]];
    out.set(b, v);
    return v;
  };
  BONES.forEach(at);
  return out;
}

function body(): { verts: Vert[]; tris: number[] } {
  const at = restPositions();
  return merge(...SKELETON.map((n) => {
    const head = at.get(n.name)!;
    const child = SKELETON.find((c) => c.parent === n.name);
    const tail = child ? at.get(child.name)! : head;
    const pad = child ? 0.02 : 0.025;
    const lo = [0, 1, 2].map((k) => Math.min(head[k]!, tail[k]!) - pad) as V3;
    const hi = [0, 1, 2].map((k) => Math.max(head[k]!, tail[k]!) + pad) as V3;
    return boxVerts(lo, hi, () => [[n.name, 1]]);
  }));
}

export const SWAY_KEYS_S = [0, 1, 2];
const swayTrack = (bone: string, i: number): Track => ({ node: bone, path: 'rotation', times: SWAY_KEYS_S, values: [20, 35, 20].map((d) => quat(Z, d + (i % 5))) });

export function characterGlb(): Buffer {
  return buildGlb({ nodes: SKELETON, joints: JOINT_ORDER, ...body(), animations: { sway: BONES.map(swayTrack) } });
}

export const qmul = (a: readonly number[], b: readonly number[]): Q => [
  a[3]! * b[0]! + a[0]! * b[3]! + a[1]! * b[2]! - a[2]! * b[1]!,
  a[3]! * b[1]! - a[0]! * b[2]! + a[1]! * b[3]! + a[2]! * b[0]!,
  a[3]! * b[2]! + a[0]! * b[1]! - a[1]! * b[0]! + a[2]! * b[3]!,
  a[3]! * b[3]! - a[0]! * b[0]! - a[1]! * b[1]! - a[2]! * b[2]!,
];
export const normalized = (q: readonly number[]): Q => {
  const l = Math.hypot(q[0]!, q[1]!, q[2]!, q[3]!);
  return [q[0]! / l, q[1]! / l, q[2]! / l, q[3]! / l];
};
export function nlerp(a: readonly number[], b: readonly number[], f: number): Q {
  const d = a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]! + a[3]! * b[3]!;
  const s = d < 0 ? -1 : 1;
  return normalized([0, 1, 2, 3].map((k) => (1 - f) * a[k]! + f * s * b[k]!));
}

const sideOf = (b: string): number => (/(^|_)l(_|$)/.test(b) ? 1 : /(^|_)r(_|$)/.test(b) ? -1 : 0);
export function poseQuat(bone: string, i: number, phase: number): Q {
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  const side = sideOf(bone);
  if (bone === 'hips') return quat(Y, 6 * s);
  if (bone === 'spine') return quat(Y, -5 * s);
  if (bone.startsWith('upper_leg')) return quat(X, -28 * side * s);
  if (bone.startsWith('lower_leg')) return quat(X, 18 + 16 * side * c);
  if (bone.startsWith('foot')) return quat(X, -10 * side * s);
  if (bone.startsWith('upper_arm')) return qmul(quat(X, 24 * side * s), quat(Z, -70 * side));
  if (bone.startsWith('lower_arm')) return quat(Y, 12 + 8 * side * c);
  if (bone.startsWith('hair') || bone.startsWith('cape') || bone.startsWith('holster')) return quat(X, 8 + 10 * Math.sin(phase - 0.5 * (i % 4)));
  return quat([X, Y, Z][i % 3]!, 4 + 6 * Math.sin(phase + 0.4 * i));
}

export const WALK_ROWS = 60;
export const walkPose = (row: number): Q[] => BONES.map((b, i) => poseQuat(b, i, (2 * Math.PI * (((row % WALK_ROWS) + WALK_ROWS) % WALK_ROWS)) / WALK_ROWS));

export function fk(rotations: readonly (readonly number[])[], item: V3 = [0, 0, 0]): Map<string, Matrix> {
  const out = new Map<string, Matrix>();
  const root = trs(item, [0, 0, 0, 1], [1, 1, 1]);
  const world = (i: number): Matrix => {
    const b = BONES[i]!;
    const known = out.get(b);
    if (known) return known;
    const p = parentOf(b);
    const local = trs(REST.get(b)!, normalized(rotations[i]!), [1, 1, 1]);
    const m = multiply(p ? world(BONES.indexOf(p)) : root, local);
    out.set(b, m);
    return m;
  };
  BONES.forEach((_, i) => world(i));
  return out;
}

export const AT_REST: Q = [0, 0, 0, 1];
export const rotationOf = (q: readonly number[]): Matrix => trs([0, 0, 0], normalized(q), [1, 1, 1]);
export const localOf = (parent: Matrix | null, child: Matrix): Matrix => multiply(parent ? invertAffine(parent) : IDENTITY, child);
export const rotationGap = (got: Matrix, want: Matrix): number => Math.max(...[0, 1, 2, 4, 5, 6, 8, 9, 10].map((k) => Math.abs(got[k]! - want[k]!)));
export const matrixGap = (got: readonly number[] | null, want: Matrix): number => (got ? Math.max(...want.map((x, k) => Math.abs(got[k]! - x))) : Infinity);
