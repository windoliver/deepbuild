import { boxVerts, buildGlb, merge, quat, type NodeSpec, type Track, type V3, type Vert } from '../526/evaluation/rig.ts';

export type { V3 };
export type ClipName = 'idle' | 'walk' | 'run' | 'jump' | 'attack';
export const CLIP_NAMES: readonly ClipName[] = ['idle', 'walk', 'run', 'jump', 'attack'];
export const EXTREMITIES = ['hips', 'head', 'hand_l', 'hand_r', 'foot_l', 'foot_r'] as const;

const X: V3 = [1, 0, 0];
const Y: V3 = [0, 1, 0];
const Z: V3 = [0, 0, 1];
const HIPS_Y = 0.95;

const NODES: NodeSpec[] = [
  { name: 'hips', t: [0, HIPS_Y, 0] },
  { name: 'spine', parent: 'hips', t: [0, 0.1, 0] },
  { name: 'head', parent: 'spine', t: [0, 0.55, 0] },
  { name: 'upper_arm_l', parent: 'spine', t: [0.21, 0.48, 0] },
  { name: 'lower_arm_l', parent: 'upper_arm_l', t: [0, -0.29, 0] },
  { name: 'hand_l', parent: 'lower_arm_l', t: [0, -0.27, 0] },
  { name: 'upper_arm_r', parent: 'spine', t: [-0.21, 0.48, 0] },
  { name: 'lower_arm_r', parent: 'upper_arm_r', t: [0, -0.29, 0] },
  { name: 'hand_r', parent: 'lower_arm_r', t: [0, -0.27, 0] },
  { name: 'upper_leg_l', parent: 'hips', t: [0.1, -0.06, 0] },
  { name: 'lower_leg_l', parent: 'upper_leg_l', t: [0, -0.43, 0] },
  { name: 'foot_l', parent: 'lower_leg_l', t: [0, -0.41, 0] },
  { name: 'upper_leg_r', parent: 'hips', t: [-0.1, -0.06, 0] },
  { name: 'lower_leg_r', parent: 'upper_leg_r', t: [0, -0.43, 0] },
  { name: 'foot_r', parent: 'lower_leg_r', t: [0, -0.41, 0] },
];

type Part = { verts: Vert[]; tris: number[] };
const rigid = (bone: string, lo: V3, hi: V3): Part => boxVerts(lo, hi, () => [[bone, 1]]);
const bothSides = (bone: string, lo: V3, hi: V3): Part[] => [
  rigid(`${bone}_l`, lo, hi),
  rigid(`${bone}_r`, [-hi[0], lo[1], lo[2]], [-lo[0], hi[1], hi[2]]),
];

function bodyOf(): Part {
  return merge(
    rigid('hips', [-0.15, 0.84, -0.1], [0.15, 1.05, 0.1]),
    rigid('spine', [-0.18, 1.05, -0.11], [0.18, 1.56, 0.11]),
    rigid('head', [-0.1, 1.6, -0.1], [0.1, 1.84, 0.12]),
    rigid('head', [-0.025, 1.68, 0.12], [0.025, 1.72, 0.16]),
    ...bothSides('upper_arm', [0.17, 1.24, -0.045], [0.25, 1.56, 0.045]),
    ...bothSides('lower_arm', [0.175, 0.99, -0.04], [0.245, 1.24, 0.04]),
    ...bothSides('hand', [0.18, 0.89, -0.04], [0.24, 0.99, 0.04]),
    ...bothSides('upper_leg', [0.04, 0.46, -0.065], [0.16, 0.9, 0.065]),
    ...bothSides('lower_leg', [0.05, 0.06, -0.055], [0.15, 0.46, 0.055]),
    ...bothSides('foot', [0.045, 0, -0.06], [0.155, 0.07, 0.17]),
  );
}

const turn = (node: string, axis: V3, times: number[], degrees: number[]): Track => ({ node, path: 'rotation', times, values: degrees.map((d) => quat(axis, d)) });
const hipsHeight = (times: number[], ys: number[]): Track => ({ node: 'hips', path: 'translation', times, values: ys.map((y) => [0, y, 0]) });

const IDLE_T = [0, 1, 2];
const idle: Track[] = [
  hipsHeight(IDLE_T, [HIPS_Y, HIPS_Y - 0.01, HIPS_Y]),
  turn('spine', X, IDLE_T, [0, 2, 0]),
  turn('head', X, IDLE_T, [0, -2, 0]),
  turn('upper_arm_l', Z, IDLE_T, [6, 8, 6]),
  turn('upper_arm_r', Z, IDLE_T, [-6, -8, -6]),
  turn('lower_arm_l', X, IDLE_T, [-8, -10, -8]),
  turn('lower_arm_r', X, IDLE_T, [-8, -10, -8]),
];

const WALK_T = [0, 0.25, 0.5, 0.75, 1];
const walk: Track[] = [
  hipsHeight(WALK_T, [0.89, 0.95, 0.89, 0.95, 0.89]),
  turn('upper_leg_l', X, WALK_T, [-25, 0, 25, 0, -25]),
  turn('upper_leg_r', X, WALK_T, [25, 0, -25, 0, 25]),
  turn('lower_leg_l', X, WALK_T, [5, 5, 5, 40, 5]),
  turn('lower_leg_r', X, WALK_T, [5, 40, 5, 5, 5]),
  turn('upper_arm_l', X, WALK_T, [20, 0, -20, 0, 20]),
  turn('upper_arm_r', X, WALK_T, [-20, 0, 20, 0, -20]),
  turn('lower_arm_l', X, WALK_T, [-15, -15, -15, -15, -15]),
  turn('lower_arm_r', X, WALK_T, [-15, -15, -15, -15, -15]),
];

const RUN_T = [0, 0.1875, 0.375, 0.5625, 0.75];
const run: Track[] = [
  hipsHeight(RUN_T, [0.86, 0.92, 0.86, 0.92, 0.86]),
  turn('spine', X, RUN_T, [12, 12, 12, 12, 12]),
  turn('upper_leg_l', X, RUN_T, [-45, 0, 35, 0, -45]),
  turn('upper_leg_r', X, RUN_T, [35, 0, -45, 0, 35]),
  turn('lower_leg_l', X, RUN_T, [20, 15, 30, 95, 20]),
  turn('lower_leg_r', X, RUN_T, [30, 95, 20, 15, 30]),
  turn('upper_arm_l', X, RUN_T, [40, 0, -45, 0, 40]),
  turn('upper_arm_r', X, RUN_T, [-45, 0, 40, 0, -45]),
  turn('lower_arm_l', X, RUN_T, [-80, -80, -80, -80, -80]),
  turn('lower_arm_r', X, RUN_T, [-80, -80, -80, -80, -80]),
];

const JUMP_T = [0, 0.2, 0.5, 0.8, 1];
const jump: Track[] = [
  hipsHeight(JUMP_T, [HIPS_Y, 0.68, 1.25, 0.76, HIPS_Y]),
  turn('spine', X, JUMP_T, [0, 25, 0, 15, 0]),
  turn('head', X, JUMP_T, [0, -10, -5, 0, 0]),
  ...(['l', 'r'] as const).flatMap((s) => [
    turn(`upper_leg_${s}`, X, JUMP_T, [0, -60, -40, -45, 0]),
    turn(`lower_leg_${s}`, X, JUMP_T, [0, 100, 80, 80, 0]),
    turn(`upper_arm_${s}`, X, JUMP_T, [0, 40, -130, -20, 0]),
    turn(`lower_arm_${s}`, X, JUMP_T, [0, -20, -20, -30, 0]),
  ]),
];

const ATTACK_T = [0, 0.1, 0.25, 0.35, 0.5];
const attack: Track[] = [
  turn('spine', Y, ATTACK_T, [0, 25, -30, -25, 0]),
  turn('head', Y, ATTACK_T, [0, -10, 15, 10, 0]),
  turn('upper_arm_r', X, ATTACK_T, [0, 40, -95, -90, 0]),
  turn('lower_arm_r', X, ATTACK_T, [0, -100, -5, -10, 0]),
  turn('upper_arm_l', X, ATTACK_T, [0, -30, 20, 15, 0]),
  turn('lower_arm_l', X, ATTACK_T, [0, -90, -90, -90, 0]),
];

export function figureGlb(): Buffer {
  return buildGlb({ nodes: NODES, joints: NODES.map((n) => n.name), ...bodyOf(), animations: { idle, walk, run, jump, attack } });
}
