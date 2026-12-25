import { buildGlb, type NodeSpec, type Track, type V3 } from '../../526/evaluation/rig.ts';
import { boxesAt } from '../../527/placements/rigs.ts';

export const HIPS_Y = 1;
export const PLANT_Y = 0.01;
export const SWING_Y = 0.04;
export const PLANT_HEIGHT = 0.03;
export const FEET = ['foot_l', 'foot_r'] as const;
export type Foot = (typeof FEET)[number];
export const GAUGES = ['gauge_a', 'gauge_b'] as const;
export const BONES = ['hips', ...FEET, ...GAUGES] as const;
export type Bone = (typeof BONES)[number];
export const CLIPS = ['idle', 'forward', 'back', 'left', 'right'] as const;
export type ClipName = (typeof CLIPS)[number];

export interface ClipSpec { at: [number, number]; span: number; gauge: [(typeof GAUGES)[number], V3]; read: [(typeof GAUGES)[number], 0 | 1 | 2] }
export const CLIP: Record<ClipName, ClipSpec> = {
  idle: { at: [0, 0], span: 2, gauge: ['gauge_a', [1, 0, 0]], read: ['gauge_a', 0] },
  forward: { at: [0, 2], span: 1, gauge: ['gauge_a', [0, 1, 0]], read: ['gauge_a', 1] },
  back: { at: [0, -2], span: 1.1, gauge: ['gauge_a', [0, 0, 1]], read: ['gauge_a', 2] },
  left: { at: [2, 0], span: 0.98, gauge: ['gauge_b', [1, 0, 0]], read: ['gauge_b', 0] },
  right: { at: [-2, 0], span: 0.9, gauge: ['gauge_b', [0, 1, 0]], read: ['gauge_b', 1] },
};

const SIDE: Record<Foot, number> = { foot_l: 0.1, foot_r: -0.1 };
export const BIND_LOCAL: Record<Bone, V3> = {
  hips: [0, HIPS_Y, 0],
  foot_l: [SIDE.foot_l, PLANT_Y - HIPS_Y, 0],
  foot_r: [SIDE.foot_r, PLANT_Y - HIPS_Y, 0],
  gauge_a: [0, 0, 0],
  gauge_b: [0, 0, 0],
};
const NODES: NodeSpec[] = BONES.map((name) => ({ name, ...(name === 'hips' ? {} : { parent: 'hips' }), t: BIND_LOCAL[name] }));

type Key = [number, number, number];
const STEPPING: Record<Foot, Key[]> = {
  foot_r: [[0, 0, PLANT_Y], [0.5, 0, PLANT_Y], [0.55, 0, SWING_Y], [0.95, 1, SWING_Y], [1, 1, PLANT_Y]],
  foot_l: [[0, 0, PLANT_Y], [0.05, 0, SWING_Y], [0.45, 1, SWING_Y], [0.5, 1, PLANT_Y], [1, 1, PLANT_Y]],
};
const START: Record<Foot, number> = { foot_r: 0.25, foot_l: -0.25 };
const KEY_PHASES = [0, 0.05, 0.45, 0.5, 0.55, 0.95, 1];

function profile(keys: readonly Key[], u: number): [number, number] {
  for (let k = 0; k + 1 < keys.length; k++) {
    const [a, sa, ya] = keys[k]!;
    const [b, sb, yb] = keys[k + 1]!;
    if (u <= b) { const f = (u - a) / (b - a); return [sa + (sb - sa) * f, ya + (yb - ya) * f]; }
  }
  const last = keys[keys.length - 1]!;
  return [last[1], last[2]];
}

export const cycleTravel = (clip: ClipName): [number, number] => [CLIP[clip].at[0] * CLIP[clip].span, CLIP[clip].at[1] * CLIP[clip].span];

export function footInCycle(clip: ClipName, foot: Foot, u: number): V3 {
  const [dx, dz] = cycleTravel(clip);
  if (clip === 'idle') return [SIDE[foot], PLANT_Y, 0];
  const [s, y] = profile(STEPPING[foot], u);
  const along = START[foot] + s;
  return [SIDE[foot] + dx * along, y, dz * along];
}

export function footAtCycles(clip: ClipName, foot: Foot, cycles: number): V3 {
  const whole = Math.floor(cycles);
  const [dx, dz] = cycleTravel(clip);
  const p = footInCycle(clip, foot, cycles - whole);
  return [p[0] + whole * dx, p[1], p[2] + whole * dz];
}

function clipTracks(clip: ClipName): Track[] {
  const { span, gauge } = CLIP[clip];
  const [dx, dz] = cycleTravel(clip);
  const hipsAt = (u: number): V3 => [dx * u, HIPS_Y, dz * u];
  const hips: Track = { node: 'hips', path: 'translation', times: [0, span], values: [hipsAt(0), hipsAt(1)] };
  const feet = FEET.map((foot): Track => ({
    node: foot, path: 'translation', times: KEY_PHASES.map((u) => u * span),
    values: KEY_PHASES.map((u) => { const w = footInCycle(clip, foot, u); const h = hipsAt(u); return [w[0] - h[0], w[1] - h[1], w[2] - h[2]]; }),
  }));
  const gauges = GAUGES.map((g): Track => {
    const v: V3 = g === gauge[0] ? gauge[1] : [0, 0, 0];
    return { node: g, path: 'translation', times: [0, span], values: [v, v] };
  });
  return [hips, ...feet, ...gauges];
}

export function blendRigGlb(): Buffer {
  return buildGlb({
    nodes: NODES, joints: [...BONES], ...boxesAt(NODES),
    animations: Object.fromEntries(CLIPS.map((c) => [c, clipTracks(c)])),
  });
}
