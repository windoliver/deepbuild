import { boxVerts, buildGlb, merge, negQ, octahedronVerts, quat, type Q, type Track, type V3, type Vert } from './rig.ts';

export const FPS = 30;
export const SPAN_S = 2.4;
export const TRAVEL = 0.5;
export const SLIDE_TRAVEL = 0.42;
export const HIPS: V3 = [0, 0.9, 0];
export const FEET = { foot_r: { x: -0.1, phase: 0 }, foot_l: { x: 0.1, phase: 6 } } as const;
export type Foot = keyof typeof FEET;
const KEY_PHASES = [0, 2, 4, 6, 9];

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
    values: keys.map((k) => { const w = footWorld(k, foot); return [w[0] - HIPS[0], w[1] - HIPS[1], w[2] - TRAVEL * (k / 10) - HIPS[2]]; }),
  };
}

const sway = (extraDeg: number): Track => ({
  node: 'spine', path: 'rotation', times: [0, 0.6, 1.2, 1.8, 2.4],
  values: [5, -5, 5, -5, 5 + extraDeg].map((d) => quat([0, 1, 0], d)),
});
const hipsTrack = (extraX: number): Track => ({ node: 'hips', path: 'translation', times: [0, 2.4], values: [HIPS, [HIPS[0] + extraX, HIPS[1], HIPS[2]]] });
const walkTracks = (extraDeg: number, extraX: number): Track[] => [hipsTrack(extraX), sway(extraDeg), footTrack('foot_l'), footTrack('foot_r')];

export const LOOP_VARIANTS = { walk: { deg: 0, m: 0 }, walk_near: { deg: 1.5, m: 0.005 }, walk_turned: { deg: 3, m: 0 }, walk_shifted: { deg: 0, m: 0.02 } } as const;
export type WalkClip = keyof typeof LOOP_VARIANTS;

export function walkerGlb(): Buffer {
  const legs = (foot: Foot): { verts: Vert[]; tris: number[] } => {
    const x = FEET[foot].x;
    return merge(
      boxVerts([x - 0.05, 0.07, -0.04], [x + 0.05, 0.9, 0.04], (p) => (p[1] > 0.5 ? [['hips', 1]] : [[foot, 0.75], ['hips', 0.25]])),
      boxVerts([x - 0.05, 0, -0.05], [x + 0.05, 0.07, 0.15], () => [[foot, 1]]),
    );
  };
  const mesh = merge(
    boxVerts([-0.15, 0.95, -0.1], [0.15, 1.35, 0.1], (p) => (p[1] > 1.2 ? [['spine', 0.75], ['hips', 0.25]] : [['hips', 1]])),
    boxVerts([-0.08, 1.4, -0.08], [0.08, 1.6, 0.08], () => [['spine', 1]]),
    legs('foot_l'), legs('foot_r'),
  );
  return buildGlb({
    nodes: [
      { name: 'hips', t: HIPS },
      { name: 'spine', parent: 'hips', t: [0, 0.25, 0] },
      { name: 'foot_l', parent: 'hips', t: [FEET.foot_l.x, 0.032 - HIPS[1], 0] },
      { name: 'foot_r', parent: 'hips', t: [FEET.foot_r.x, 0.032 - HIPS[1], 0] },
    ],
    joints: ['hips', 'spine', 'foot_l', 'foot_r'],
    ...mesh,
    animations: Object.fromEntries(Object.entries(LOOP_VARIANTS).map(([name, v]) => [name, walkTracks(v.deg, v.m)])),
  });
}

export const KEY_TIMES = [0, 0.37, 1.13, 1.91];
export const SAMPLER_JOINTS = ['step_t', 'linear_t', 'linear_r', 'cubic_t', 'cubic_r'] as const;

export function samplersGlb(): Buffer {
  const rotKeys: Q[] = [quat([0, 1, 0], 10), negQ(quat([0, 1, 0], 170)), quat([1, 0, 0], 40), quat([0, 0, 1], -60)];
  const cubicValues: Q[] = [quat([0, 1, 0], 0), quat([1, 1, 0], 50), quat([0, 1, 1], -30), quat([1, 0, 1], 80)];
  const tracks: Track[] = [
    { node: 'step_t', path: 'translation', interpolation: 'STEP', times: KEY_TIMES, values: [[0, 0, 0], [0.3, 0.1, 0], [-0.2, 0.4, 0.1], [0.5, 0, -0.3]] },
    { node: 'linear_t', path: 'translation', interpolation: 'LINEAR', times: KEY_TIMES, values: [[0, 0, 0], [0.6, -0.2, 0.1], [0.1, 0.5, -0.4], [-0.3, 0.2, 0.2]] },
    { node: 'linear_r', path: 'rotation', interpolation: 'LINEAR', times: KEY_TIMES, values: rotKeys },
    {
      node: 'cubic_t', path: 'translation', interpolation: 'CUBICSPLINE', times: KEY_TIMES,
      values: [[0, 0, 0], [0, 0, 0], [1, 0.5, 0], [-0.8, 1.2, 0.3], [0.6, -0.2, 0.1], [0.4, -1, 0.6], [1.5, 0, -0.5], [0.1, 0.5, -0.4], [-0.6, 0.3, 0.9], [0.2, 0.2, 0.2], [-0.3, 0.2, 0.2], [0, 0, 0]],
    },
    {
      node: 'cubic_r', path: 'rotation', interpolation: 'CUBICSPLINE', times: KEY_TIMES,
      values: [[0, 0, 0, 0], cubicValues[0]!, [0.6, -0.4, 0.2, 0], [0.3, 0.5, -0.6, 0.2], cubicValues[1]!, [-0.5, 0.4, 0.3, -0.2], [0.4, -0.3, 0.5, 0.1], cubicValues[2]!, [0.2, 0.6, -0.3, -0.4], [-0.4, 0.2, 0.3, 0.2], cubicValues[3]!, [0, 0, 0, 0]],
    },
  ];
  const offsets: Record<(typeof SAMPLER_JOINTS)[number], V3> = { step_t: [-1, 1, 0], linear_t: [-0.5, 1, 0], linear_r: [0, 1, 0], cubic_t: [0.5, 1, 0], cubic_r: [1, 1, 0] };
  const mesh = merge(...SAMPLER_JOINTS.map((j) => boxVerts([offsets[j][0] - 0.05, 0.95, -0.05], [offsets[j][0] + 0.05, 1.05, 0.05], () => [[j, 1]])));
  return buildGlb({
    nodes: [{ name: 'rig' }, ...SAMPLER_JOINTS.map((j) => ({ name: j, parent: 'rig', t: offsets[j] }))],
    joints: [...SAMPLER_JOINTS],
    ...mesh,
    animations: { samplers: tracks },
  });
}

export const CHAIN = ['first', 'second', 'third'] as const;
export const CHAIN_T: Record<(typeof CHAIN)[number], V3> = { first: [1, 0, 0], second: [0, 1, 0], third: [0, 0, 0.5] };
export const BEND_TIMES = [0, 0.8, 1.6, 2.05];
export const BEND_DEG = [0, 70, -40, 20];

export function chainGlb(): Buffer {
  const mesh = merge(
    boxVerts([0.9, -0.1, -0.1], [1.1, 0.1, 0.1], () => [['first', 1]]),
    boxVerts([0.9, 0.9, -0.1], [1.1, 1.1, 0.1], () => [['second', 1]]),
    boxVerts([0.9, 0.9, 0.4], [1.1, 1.1, 0.6], () => [['third', 1]]),
  );
  return buildGlb({
    nodes: [
      { name: 'first', t: CHAIN_T.first },
      { name: 'second', parent: 'first', t: CHAIN_T.second },
      { name: 'third', parent: 'second', t: CHAIN_T.third },
    ],
    joints: ['first', 'third', 'second'],
    ...mesh,
    animations: { bend: [{ node: 'third', path: 'rotation', times: BEND_TIMES, values: BEND_DEG.map((d) => quat([0, 0, 1], d)) }] },
  });
}

export const STRETCHED = { t: [-0.8, 1, 0] as V3, r: quat([1, 2, 0.5], 35), s: [2, 1, 0.5] as V3 };
export const MIRRORED = { t: [0.8, 1, 0] as V3, r: quat([0.3, 1, -0.4], 25), s: [-1, 1, 1] as V3 };

export function scaledGlb(): Buffer {
  const mesh = merge(octahedronVerts(STRETCHED.t, 0.2, 'stretched'), octahedronVerts(MIRRORED.t, 0.2, 'mirrored'));
  return buildGlb({
    nodes: [{ name: 'rig' }, { name: 'stretched', parent: 'rig', ...STRETCHED }, { name: 'mirrored', parent: 'rig', ...MIRRORED }],
    joints: ['stretched', 'mirrored'],
    binds: { stretched: STRETCHED.t, mirrored: MIRRORED.t },
    ...mesh,
    animations: {},
  });
}
