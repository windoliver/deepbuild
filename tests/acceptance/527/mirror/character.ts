import { boxVerts, buildGlb, channelsOf, merge, quat, readGlb, worldsAt, type Matrix, type NodeSpec, type Q, type Track, type V3 } from '../../526/evaluation/rig.ts';

export const BONES = [
  'hips', 'spine', 'head',
  'upper_arm_l', 'lower_arm_l', 'hand_l', 'upper_arm_r', 'lower_arm_r', 'hand_r',
  'upper_leg_l', 'lower_leg_l', 'foot_l', 'upper_leg_r', 'lower_leg_r', 'foot_r',
] as const;
type Bone = (typeof BONES)[number];
export const mirrorBone = (b: Bone): Bone => (b.endsWith('_l') ? `${b.slice(0, -2)}_r` : b.endsWith('_r') ? `${b.slice(0, -2)}_l` : b) as Bone;

const HIPS: V3 = [0, 0.9, 0];
export const UPPER_ARM = 0.23;
export const LONGER_UPPER_ARM = UPPER_ARM * 1.08;
const FOREARM = 0.22;
const WALK_SPEED = 0.5;
const WALK_SPAN = 2.4;
export const TURN_TRAVEL: V3 = [1.2, 0, 0.4];
export const TURN_YAW_DEG = -90;
export const TURN_END = 1;
const TURN_SPAN = 1.2;
const FEET = { foot_r: { x: -0.1, phase: 0 }, foot_l: { x: 0.1, phase: 6 } } as const;
type Foot = keyof typeof FEET;
const KEY_PHASES = [0, 2, 4, 6, 9];
const SWAY_TIMES = [0, 0.6, 1.2, 1.8, 2.4];

function skeleton(leftUpperArm: number): (NodeSpec & { name: Bone })[] {
  return [
    { name: 'hips', t: HIPS },
    { name: 'spine', parent: 'hips', t: [0, 0.12, 0] },
    { name: 'head', parent: 'spine', t: [0, 0.5, 0] },
    { name: 'upper_arm_l', parent: 'spine', t: [0.18, 0.38, 0] },
    { name: 'lower_arm_l', parent: 'upper_arm_l', t: [leftUpperArm, 0, 0] },
    { name: 'hand_l', parent: 'lower_arm_l', t: [FOREARM, 0, 0] },
    { name: 'upper_arm_r', parent: 'spine', t: [-0.18, 0.38, 0] },
    { name: 'lower_arm_r', parent: 'upper_arm_r', t: [-UPPER_ARM, 0, 0] },
    { name: 'hand_r', parent: 'lower_arm_r', t: [-FOREARM, 0, 0] },
    { name: 'upper_leg_l', parent: 'hips', t: [0.1, -0.05, 0] },
    { name: 'lower_leg_l', parent: 'upper_leg_l', t: [0, -0.4, 0] },
    { name: 'foot_l', parent: 'hips', t: [FEET.foot_l.x, 0.032 - HIPS[1], 0] },
    { name: 'upper_leg_r', parent: 'hips', t: [-0.1, -0.05, 0] },
    { name: 'lower_leg_r', parent: 'upper_leg_r', t: [0, -0.4, 0] },
    { name: 'foot_r', parent: 'hips', t: [FEET.foot_r.x, 0.032 - HIPS[1], 0] },
  ];
}

function footWorld(tenths: number, foot: Foot): V3 {
  const { x, phase } = FEET[foot];
  const u = tenths + phase;
  const c = Math.floor(u / 12);
  const p = u - 12 * c;
  const spot = 0.15 + 0.6 * c - 0.05 * phase;
  const z = p <= 6 ? spot : spot + (0.6 * (p - 6)) / 6;
  const y = p <= 2 ? 0.032 - 0.004 * p : p <= 4 ? 0.024 : p <= 6 ? 0.024 + 0.004 * (p - 4) : p <= 9 ? 0.032 + (0.118 * (p - 6)) / 3 : 0.15 - (0.118 * (p - 9)) / 3;
  return [x, y, z];
}

function footTrack(foot: Foot): Track {
  const keys = Array.from({ length: 25 }, (_, k) => k).filter((k) => k === 0 || k === 24 || KEY_PHASES.includes((k + FEET[foot].phase) % 12));
  return {
    node: foot, path: 'translation', times: keys.map((k) => k / 10),
    values: keys.map((k) => { const w = footWorld(k, foot); return [w[0] - HIPS[0], w[1] - HIPS[1], w[2] - WALK_SPEED * (k / 10) - HIPS[2]]; }),
  };
}

const swing = (node: Bone, axis: V3, deg: number[]): Track => ({ node, path: 'rotation', times: SWAY_TIMES, values: deg.map((d) => quat(axis, d)) });

const WALK: Track[] = [
  { node: 'hips', path: 'translation', times: [0, WALK_SPAN], values: [HIPS, [HIPS[0], HIPS[1], HIPS[2] + WALK_SPEED * WALK_SPAN]] },
  swing('spine', [0, 1, 0.5], [6, -6, 6, -6, 6]),
  swing('upper_arm_l', [1, 0, 0.4], [25, -25, 25, -25, 25]),
  swing('upper_arm_r', [1, 0, -0.4], [-25, 25, -25, 25, -25]),
  swing('lower_arm_l', [0, 1, 0], [10, 35, 10, 35, 10]),
  swing('lower_arm_r', [0, 1, 0], [-35, -10, -35, -10, -35]),
  swing('upper_leg_l', [1, 0, 0.2], [-20, 20, -20, 20, -20]),
  swing('upper_leg_r', [1, 0, -0.2], [20, -20, 20, -20, 20]),
  swing('lower_leg_l', [1, 0, 0], [30, 5, 30, 5, 30]),
  swing('lower_leg_r', [1, 0, 0], [5, 30, 5, 30, 5]),
  footTrack('foot_l'), footTrack('foot_r'),
];

const IDENTITY_Q: Q = [0, 0, 0, 1];
const TURN: Track[] = [
  { node: 'hips', path: 'translation', times: [0, TURN_END], values: [HIPS, HIPS.map((v, k) => v + TURN_TRAVEL[k]!)] },
  { node: 'hips', path: 'rotation', times: [0, TURN_END], values: [IDENTITY_Q, quat([0, 1, 0], TURN_YAW_DEG)] },
  { node: 'spine', path: 'rotation', times: [0, TURN_SPAN], values: [IDENTITY_Q, IDENTITY_Q] },
];

function restPositions(nodes: (NodeSpec & { name: Bone })[]): Map<Bone, V3> {
  const out = new Map<Bone, V3>();
  const at = (n: NodeSpec & { name: Bone }): V3 => {
    const own: V3 = n.t ?? [0, 0, 0];
    const parent: V3 = n.parent ? at(nodes.find((x) => x.name === n.parent)!) : [0, 0, 0];
    return [parent[0] + own[0], parent[1] + own[1], parent[2] + own[2]];
  };
  for (const n of nodes) out.set(n.name, at(n));
  return out;
}

export function characterGlb(leftUpperArm = UPPER_ARM): Buffer {
  const nodes = skeleton(leftUpperArm);
  const rest = restPositions(nodes);
  const mesh = merge(...BONES.map((b) => {
    const c = rest.get(b)!;
    return boxVerts([c[0] - 0.03, c[1] - 0.03, c[2] - 0.03], [c[0] + 0.03, c[1] + 0.03, c[2] + 0.03], () => [[b, 1]]);
  }));
  return buildGlb({ nodes, joints: [...BONES], ...mesh, animations: { walk: WALK, turn: TURN } });
}

export function clipWorlds(glb: Buffer, clip: 'walk' | 'turn', t: number): Map<Bone, Matrix> {
  const g = readGlb(glb);
  const worlds = worldsAt(g, channelsOf(g, clip), t);
  const names = (g.json.nodes as { name: string }[]).map((n) => n.name);
  return new Map(BONES.map((b) => [b, worlds.get(names.indexOf(b))!]));
}

export const positionOf = (m: readonly number[]): V3 => [m[12]!, m[13]!, m[14]!];
export const reflected = (p: V3): V3 => [-p[0], p[1], p[2]];

export function rootTravel(glb: Buffer, clip: 'walk' | 'turn', t: number): number {
  const a = positionOf(clipWorlds(glb, clip, 0).get('hips')!);
  const b = positionOf(clipWorlds(glb, clip, t).get('hips')!);
  return Math.hypot(b[0] - a[0], b[2] - a[2]);
}

export type { V3 };
