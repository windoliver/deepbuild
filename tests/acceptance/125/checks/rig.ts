import { Bin, type Vec3 } from './fixtures.ts';

const JOINTS: [string, string | null, Vec3][] = [
  ['hips', null, [0, 1.0, 0]],
  ['spine', 'hips', [0, 1.2, 0]],
  ['chest', 'spine', [0, 1.4, 0]],
  ['neck', 'chest', [0, 1.55, 0]],
  ['head', 'neck', [0, 1.65, 0]],
  ['left_upper_arm', 'chest', [0.2, 1.45, 0]],
  ['left_forearm', 'left_upper_arm', [0.45, 1.45, 0]],
  ['left_hand', 'left_forearm', [0.7, 1.45, 0]],
  ['right_upper_arm', 'chest', [-0.2, 1.45, 0]],
  ['right_forearm', 'right_upper_arm', [-0.45, 1.45, 0]],
  ['right_hand', 'right_forearm', [-0.7, 1.45, 0]],
  ['left_thigh', 'hips', [0.1, 0.95, 0]],
  ['left_shin', 'left_thigh', [0.1, 0.5, 0]],
  ['left_foot', 'left_shin', [0.1, 0.08, 0]],
  ['right_thigh', 'hips', [-0.1, 0.95, 0]],
  ['right_shin', 'right_thigh', [-0.1, 0.5, 0]],
  ['right_foot', 'right_shin', [-0.1, 0.08, 0]],
];

const MAIN_CHILD: Record<string, string> = {
  spine: 'chest', chest: 'neck', neck: 'head',
  left_upper_arm: 'left_forearm', left_forearm: 'left_hand', right_upper_arm: 'right_forearm', right_forearm: 'right_hand',
  left_thigh: 'left_shin', left_shin: 'left_foot', right_thigh: 'right_shin', right_shin: 'right_foot',
};
const HALF: Record<string, number> = { head: 0.1, hips: 0.06 };

const index = (name: string): number => JOINTS.findIndex(([n]) => n === name);
const world = (name: string): Vec3 => JOINTS[index(name)]![2];

export interface Rig { glb: Buffer; handVertices: Vec3[]; handFirst: number }

export function rig(handOnRightShin: number): Rig {
  const positions: number[] = [], joints: number[] = [], weights: number[] = [], indices: number[] = [];
  let handFirst = -1;
  const handVertices: Vec3[] = [];
  for (const [name] of JOINTS) {
    const a = world(name), b = MAIN_CHILD[name] ? world(MAIN_CHILD[name]) : a, w = HALF[name] ?? 0.04;
    const lo = [0, 1, 2].map((c) => Math.min(a[c]!, b[c]!) - w), hi = [0, 1, 2].map((c) => Math.max(a[c]!, b[c]!) + w);
    const base = positions.length / 3;
    if (name === 'left_hand') handFirst = base;
    for (let corner = 0; corner < 8; corner++) {
      const p: Vec3 = [corner & 1 ? hi[0]! : lo[0]!, corner & 2 ? hi[1]! : lo[1]!, corner & 4 ? hi[2]! : lo[2]!];
      positions.push(...p);
      if (name === 'left_hand' && handOnRightShin > 0) {
        joints.push(index('left_hand'), index('right_shin'), 0, 0);
        weights.push(1 - handOnRightShin, handOnRightShin, 0, 0);
      } else {
        joints.push(index(name), 0, 0, 0);
        weights.push(1, 0, 0, 0);
      }
      if (name === 'left_hand') handVertices.push(p);
    }
    for (const face of [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]]) {
      const [p, q, r, s] = face.map((v) => base + v) as [number, number, number, number];
      indices.push(p, q, r, p, r, s);
    }
  }
  const bin = new Bin();
  const attributes = {
    POSITION: bin.floats(positions, 'VEC3', true),
    JOINTS_0: bin.ints(joints, 'VEC4', 5121),
    WEIGHTS_0: bin.floats(weights, 'VEC4'),
  };
  const ibm = bin.floats(JOINTS.flatMap(([, , p]) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -p[0], -p[1], -p[2], 1]), 'MAT4');
  const indicesAccessor = bin.ints(indices, 'SCALAR', 5125);
  const nodes = JOINTS.map(([name, parent, p]) => {
    const from = parent ? world(parent) : [0, 0, 0];
    const children = JOINTS.flatMap(([, of], i) => (of === name ? [i] : []));
    return { name, translation: [0, 1, 2].map((c) => p[c]! - from[c]!), ...(children.length ? { children } : {}) };
  });
  const glb = bin.glb({
    asset: { version: '2.0', generator: 'acceptance 125 checks' },
    scene: 0, scenes: [{ nodes: [0, JOINTS.length] }],
    nodes: [...nodes, { name: 'body', mesh: 0, skin: 0, translation: [2, 0, 0] }],
    meshes: [{ name: 'body', primitives: [{ attributes, indices: indicesAccessor, mode: 4 }] }],
    skins: [{ name: 'body', joints: JOINTS.map((_, i) => i), inverseBindMatrices: ibm, skeleton: 0 }],
  });
  return { glb, handVertices, handFirst };
}

export function distanceToSegment(p: Vec3, a: Vec3, b: Vec3): number {
  const ab = [0, 1, 2].map((c) => b[c]! - a[c]!), ap = [0, 1, 2].map((c) => p[c]! - a[c]!);
  const len = ab.reduce((s, v) => s + v * v, 0);
  const t = len ? Math.max(0, Math.min(1, ab.reduce((s, v, c) => s + v * ap[c]!, 0) / len)) : 0;
  return Math.hypot(...[0, 1, 2].map((c) => a[c]! + t * ab[c]! - p[c]!));
}

export const RIGHT_SHIN: [Vec3, Vec3] = [world('right_shin'), world('right_foot')];
