import { boxVerts, buildGlb, channelsOf, merge, quat, readGlb, sampleChannel, worldsAt, type Matrix, type NodeSpec, type Track, type V3, type Vert } from '../../526/evaluation/rig.ts';
import type { Channel } from '../../1988/glb.ts';

export type { Matrix, NodeSpec };

export function boxesAt(nodes: readonly NodeSpec[]): { verts: Vert[]; tris: number[] } {
  const at = (name: string): V3 => {
    const n = nodes.find((x) => x.name === name)!;
    const p = n.parent ? at(n.parent) : ([0, 0, 0] as V3);
    const t = n.t ?? [0, 0, 0];
    return [p[0] + t[0], p[1] + t[1], p[2] + t[2]];
  };
  return merge(...nodes.map((n) => {
    const c = at(n.name);
    return boxVerts([c[0] - 0.03, c[1] - 0.03, c[2] - 0.03], [c[0] + 0.03, c[1] + 0.03, c[2] + 0.03], () => [[n.name, 1]]);
  }));
}

const AXES: V3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const Z: V3 = [0, 0, 1];
const X: V3 = [1, 0, 0];
const turn = (node: string, axis: V3, deg: number[], times: number[]): Track => ({ node, path: 'rotation', times, values: deg.map((d) => quat(axis, d)) });
const angleAbout = (q: readonly number[], axis: 0 | 1 | 2): number => (2 * Math.atan2(q[axis]!, q[3]!) * 180) / Math.PI;

export const HUMANOID: NodeSpec[] = [
  { name: 'hips', t: [0, 0.95, 0] },
  { name: 'spine', parent: 'hips', t: [0, 0.12, 0] },
  { name: 'chest', parent: 'spine', t: [0, 0.15, 0] },
  { name: 'neck', parent: 'chest', t: [0, 0.2, 0] },
  { name: 'head', parent: 'neck', t: [0, 0.1, 0] },
  { name: 'upper_arm_l', parent: 'chest', t: [0.18, 0.15, 0] },
  { name: 'lower_arm_l', parent: 'upper_arm_l', t: [0.28, 0, 0] },
  { name: 'hand_l', parent: 'lower_arm_l', t: [0.25, 0, 0] },
  { name: 'upper_arm_r', parent: 'chest', t: [-0.18, 0.15, 0] },
  { name: 'lower_arm_r', parent: 'upper_arm_r', t: [-0.28, 0, 0] },
  { name: 'hand_r', parent: 'lower_arm_r', t: [-0.25, 0, 0] },
  { name: 'finger_r', parent: 'hand_r', t: [-0.08, 0, 0] },
  { name: 'upper_leg_l', parent: 'hips', t: [0.1, -0.05, 0] },
  { name: 'lower_leg_l', parent: 'upper_leg_l', t: [0, -0.42, 0] },
  { name: 'foot_l', parent: 'lower_leg_l', t: [0, -0.42, 0.03] },
  { name: 'upper_leg_r', parent: 'hips', t: [-0.1, -0.05, 0] },
  { name: 'lower_leg_r', parent: 'upper_leg_r', t: [0, -0.42, 0] },
  { name: 'foot_r', parent: 'lower_leg_r', t: [0, -0.42, 0.03] },
];
export const BONES = HUMANOID.map((n) => n.name);
export const ARM_R = ['upper_arm_r', 'lower_arm_r', 'hand_r', 'finger_r'];
export const HUMANOID_REQUIRED = ['hips', 'spine', 'head', 'upper_arm_r', 'lower_arm_r', 'hand_r'];
export const FOREARM_LIMIT: [number, number] = [-45, 45];
const KEY_TIMES = [0, 1, 2];

const idleTrack = (name: string, k: number): Track => turn(name, AXES[k % 3]!, [4 + k, -3 - k / 2, 5 + k / 3], KEY_TIMES);
const waveTrack = (name: string, k: number): Track =>
  name === 'lower_arm_r' ? turn(name, Z, [20, 50, 80], KEY_TIMES) : turn(name, AXES[(k + 1) % 3]!, [18 + 2 * k, -12 - k, 25 + k], KEY_TIMES);

export type JointOrder = 'nodes' | 'reversed';
export function humanoidGlb(order: JointOrder): Buffer {
  return buildGlb({
    nodes: HUMANOID, joints: order === 'nodes' ? BONES : [...BONES].reverse(), ...boxesAt(HUMANOID),
    animations: { idle: BONES.map(idleTrack), wave: BONES.map(waveTrack) },
  });
}

export interface Pose { masked: ReadonlySet<string>; forearmLimit: [number, number] | null }
export function humanoidWorlds(glb: Buffer, t: number, pose: Pose): Map<string, Matrix> {
  const g = readGlb(glb);
  const names = (g.json.nodes as { name: string }[]).map((n) => n.name);
  const idle = channelsOf(g, 'idle');
  const wave = channelsOf(g, 'wave');
  const of = (list: Channel[], name: string): Channel => list.find((c) => c.node === names.indexOf(name) && c.path === 'rotation')!;
  const chosen = BONES.map((b): Channel => {
    const c = of(pose.masked.has(b) ? wave : idle, b);
    if (b !== 'lower_arm_r' || !pose.forearmLimit || !pose.masked.has(b)) return c;
    const deg = angleAbout(sampleChannel(c, t), 2);
    const held = Math.min(pose.forearmLimit[1], Math.max(pose.forearmLimit[0], deg));
    return { node: c.node, path: 'rotation', times: [0], values: [quat(Z, held)], interpolation: 'LINEAR' };
  });
  const worlds = worldsAt(g, chosen, t);
  return new Map(names.map((n, i) => [n, worlds.get(i)!] as const).filter(([n]) => BONES.includes(n)));
}

export const NECK_RIG: NodeSpec[] = [
  { name: 'hips', t: [0, 1, 0] },
  { name: 'spine', parent: 'hips', t: [0, 0.2, 0] },
  { name: 'neck', parent: 'spine', t: [0, 0.3, 0] },
  { name: 'head', parent: 'neck', t: [0, 0.1, 0] },
];
export const NECK_REQUIRED = ['hips', 'spine', 'head'];
export const HEAD_BASE_DEG = 6;
export const NOD_PEAK_DEG = 8;
export const HEAD_LIMIT_DEG = 10;
export function neckGlb(): Buffer {
  return buildGlb({
    nodes: NECK_RIG, joints: NECK_RIG.map((n) => n.name), ...boxesAt(NECK_RIG),
    animations: {
      base: [turn('spine', X, [2, 2], [0, 2]), turn('neck', X, [3, -3], [0, 2]), turn('head', X, [HEAD_BASE_DEG, HEAD_BASE_DEG], [0, 2])],
      nod: [turn('neck', X, [0, NOD_PEAK_DEG, 0], KEY_TIMES), turn('head', X, [0, NOD_PEAK_DEG, 0], KEY_TIMES)],
    },
  });
}
export function headPitchDeg(glb: Buffer, t: number, limit: number | null): number {
  const g = readGlb(glb);
  const head = (g.json.nodes as { name: string }[]).findIndex((n) => n.name === 'head');
  const rot = (clip: string): Channel => channelsOf(g, clip).find((c) => c.node === head && c.path === 'rotation')!;
  const nod = rot('nod');
  const sum = angleAbout(sampleChannel(rot('base'), t), 0) + angleAbout(sampleChannel(nod, t), 0) - angleAbout(nod.values[0]!, 0);
  return limit === null ? sum : Math.min(limit, Math.max(-limit, sum));
}

export const ARM_RIG: NodeSpec[] = [
  { name: 'upper_arm', t: [0, 1.4, 0] },
  { name: 'lower_arm', parent: 'upper_arm', t: [0.3, 0, 0] },
  { name: 'hand', parent: 'lower_arm', t: [0.25, 0, 0] },
];
export const HOLD_DEG = 40;
export const BEND_DEG = 90;
export function armGlb(): Buffer {
  return buildGlb({
    nodes: ARM_RIG, joints: ARM_RIG.map((n) => n.name), ...boxesAt(ARM_RIG),
    animations: { hold: [turn('lower_arm', Z, [HOLD_DEG, HOLD_DEG], [0, 2])], bend: [turn('lower_arm', Z, [BEND_DEG, BEND_DEG], [0, 1])] },
  });
}
