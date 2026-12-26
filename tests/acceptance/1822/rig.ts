import { angleDeg, boxVerts, buildGlb, channelsOf, merge, nodeIndex, quat, readGlb, sampleChannel, type Q, type Track, type V3 } from '../526/evaluation/rig.ts';

export const FPS = 30;
export const SPAN_S = 1.2;
export const BEND_AT_S = 0.5;
export const PAST_DEG = 10;
export const FOREARM = 'lower_arm_l';
export const WALK_FOREARM_PEAK = { deg: 35, at_s: 0.3 };
export type Clip = 'walk' | 'walk_bent';

const WALK_TIMES = [0, 0.3, 0.6, 0.9, 1.2];
const BEND_TIMES = [0, 0.4, 0.6, 1.2];
const SIDES = { l: 1, r: -1 } as const;
const FOREARM_AXIS: V3 = [0, -1, 0];

interface Joint { name: string; parent?: string; at: V3 }

function skeleton(): Joint[] {
  const joints: Joint[] = [
    { name: 'hips', at: [0, 1, 0] },
    { name: 'spine', parent: 'hips', at: [0, 1.1, 0] },
    { name: 'chest', parent: 'spine', at: [0, 1.25, 0] },
    { name: 'upper_chest', parent: 'chest', at: [0, 1.4, 0] },
    { name: 'neck', parent: 'upper_chest', at: [0, 1.55, 0] },
    { name: 'head', parent: 'neck', at: [0, 1.65, 0] },
  ];
  for (const [s, x] of Object.entries(SIDES)) {
    joints.push(
      { name: `shoulder_${s}`, parent: 'upper_chest', at: [0.05 * x, 1.5, 0] },
      { name: `upper_arm_${s}`, parent: `shoulder_${s}`, at: [0.18 * x, 1.5, 0] },
      { name: `lower_arm_${s}`, parent: `upper_arm_${s}`, at: [0.46 * x, 1.5, 0] },
      { name: `hand_${s}`, parent: `lower_arm_${s}`, at: [0.72 * x, 1.5, 0] },
      { name: `upper_leg_${s}`, parent: 'hips', at: [0.1 * x, 0.95, 0] },
      { name: `lower_leg_${s}`, parent: `upper_leg_${s}`, at: [0.1 * x, 0.52, 0] },
      { name: `foot_${s}`, parent: `lower_leg_${s}`, at: [0.1 * x, 0.08, 0] },
      { name: `toes_${s}`, parent: `foot_${s}`, at: [0.1 * x, 0.02, 0.13] },
    );
  }
  return joints;
}

const turn = (node: string, axis: V3, degs: number[]): Track => ({ node, path: 'rotation', times: WALK_TIMES, values: degs.map((d) => quat(axis, d)) });

function walkTracks(): Track[] {
  return [
    turn('upper_leg_l', [-1, 0, 0], [20, 0, -20, 0, 20]),
    turn('upper_leg_r', [-1, 0, 0], [-20, 0, 20, 0, -20]),
    turn('lower_leg_l', [1, 0, 0], [5, 30, 5, 10, 5]),
    turn('lower_leg_r', [1, 0, 0], [5, 10, 5, 30, 5]),
    turn('upper_arm_l', [0, 1, 0], [-15, 0, 15, 0, -15]),
    turn('upper_arm_r', [0, 1, 0], [-15, 0, 15, 0, -15]),
    turn(FOREARM, FOREARM_AXIS, [20, WALK_FOREARM_PEAK.deg, 20, 30, 20]),
    turn('lower_arm_r', [0, 1, 0], [20, 30, 20, 30, 20]),
  ];
}

function bendingForearm(elbowMaxDeg: number): Track {
  const keyDeg = elbowMaxDeg - PAST_DEG;
  const span = BEND_TIMES[2]! - BEND_TIMES[1]!;
  const half = ((keyDeg * Math.PI) / 180) / 2;
  const speed = Math.tan((PAST_DEG * Math.PI) / 180) / (0.125 * span);
  const out: Q = [FOREARM_AXIS[0] * Math.cos(half) * speed / 2, FOREARM_AXIS[1] * Math.cos(half) * speed / 2, FOREARM_AXIS[2] * Math.cos(half) * speed / 2, (-Math.sin(half) * speed) / 2];
  const zero: Q = [0, 0, 0, 0];
  const back = out.map((v) => -v) as Q;
  return {
    node: FOREARM, path: 'rotation', interpolation: 'CUBICSPLINE', times: BEND_TIMES,
    values: [zero, quat(FOREARM_AXIS, 20), zero, zero, quat(FOREARM_AXIS, keyDeg), out, back, quat(FOREARM_AXIS, keyDeg), zero, zero, quat(FOREARM_AXIS, 20), zero],
  };
}

export function humanoidGlb(elbowMaxDeg?: number, without: readonly string[] = []): Buffer {
  const joints = skeleton().filter((j) => !without.includes(j.name));
  const where = new Map(joints.map((j) => [j.name, j.at]));
  const walk = walkTracks();
  return buildGlb({
    nodes: joints.map((j) => {
      const up = j.parent ? where.get(j.parent)! : ([0, 0, 0] as V3);
      return { name: j.name, ...(j.parent ? { parent: j.parent } : {}), t: [j.at[0] - up[0], j.at[1] - up[1], j.at[2] - up[2]] as V3 };
    }),
    joints: joints.map((j) => j.name),
    ...merge(...joints.map((j) => boxVerts([j.at[0] - 0.03, j.at[1] - 0.03, j.at[2] - 0.03], [j.at[0] + 0.03, j.at[1] + 0.03, j.at[2] + 0.03], () => [[j.name, 1]]))),
    animations: { walk, ...(elbowMaxDeg === undefined ? {} : { walk_bent: [...walk.filter((t) => t.node !== FOREARM), bendingForearm(elbowMaxDeg)] }) },
  });
}

export function forearmDeg(glb: Buffer, clip: Clip, t: number): number {
  const g = readGlb(glb);
  const channel = channelsOf(g, clip).find((c) => c.node === nodeIndex(g, FOREARM) && c.path === 'rotation')!;
  return angleDeg(sampleChannel(channel, t), [0, 0, 0, 1]);
}

export function keyTimes(glb: Buffer, clip: Clip): number[] {
  return [...new Set(channelsOf(readGlb(glb), clip).flatMap((c) => c.times))].sort((a, b) => a - b);
}

export const frameTimes = (): number[] => Array.from({ length: Math.round(SPAN_S * FPS) + 1 }, (_, n) => n / FPS);

export function walkPeaks(): Map<string, number> {
  return new Map(walkTracks().map((t) => [t.node, Math.max(...t.values.map((q) => angleDeg(q, [0, 0, 0, 1])))]));
}
