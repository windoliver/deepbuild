import { boxVerts, buildGlb, channelsOf, merge, nodeIndex, quat, readGlb, sampleChannel, type Track, type V3, type Vert } from '../526/evaluation/rig.ts';

export type { V3 };

export const KEY_STEP = 0.05;
export const HIPS_Y = 0.9;
export const WALK_SPEED = 1.2;
export const WALK_CYCLES = 4;
export const STOP_S = 2.25;
export const STOP_MOVING_S = 2;
export const FEET = { foot_r: -0.1, foot_l: 0.1 } as const;
export type Foot = keyof typeof FEET;

const LAND = 0.032;
const LOW = 0.024;
const PEAK = 0.12;
const SINK_SPEED = 0.04;

interface Stance { kind: 'stance'; from: number; to: number; z: number }
interface Swing { kind: 'swing'; from: number; to: number; z0: number; z1: number }
type Phase = Stance | Swing;
const stance = (from: number, to: number, z: number): Stance => ({ kind: 'stance', from, to, z });
const swing = (from: number, to: number, z0: number, z1: number): Swing => ({ kind: 'swing', from, to, z0, z1 });

function footHeightAndZ(phases: Phase[], tau: number): [number, number] {
  const p = phases.find((x) => tau >= x.from - 1e-9 && tau <= x.to + 1e-9);
  if (!p) throw Error(`no phase holds ${tau}`);
  if (p.kind === 'stance') return [Math.max(LOW, LAND - SINK_SPEED * (tau - p.from), LAND - SINK_SPEED * (p.to - tau)), p.z];
  const f = (tau - p.from) / (p.to - p.from);
  return [f <= 0.5 ? LAND + (PEAK - LAND) * 2 * f : PEAK - (PEAK - LAND) * (2 * f - 1), p.z0 + (p.z1 - p.z0) * f];
}

export const walkRoot = (tau: number): number => WALK_SPEED * tau;
export const stopRoot = (tau: number): number => {
  const s = Math.min(tau, STOP_MOVING_S);
  return 1.2 * s - 0.30375 * s * s + 0.00125 * s * s * s;
};
export const STOP_TRAVEL = stopRoot(STOP_MOVING_S);

const WALK_FEET: Record<Foot, Phase[]> = {
  foot_r: [stance(-0.25, 0.25, 0), swing(0.25, 0.75, 0, 1.2), stance(0.75, 1.25, 1.2)],
  foot_l: [swing(-0.25, 0.25, -0.6, 0.6), stance(0.25, 0.75, 0.6), swing(0.75, 1.25, 0.6, 1.8)],
};
const STOP_FEET: Record<Foot, Phase[]> = {
  foot_r: [stance(-0.25, 0.25, 0), swing(0.25, 0.75, 0, STOP_TRAVEL), stance(0.75, 99, STOP_TRAVEL)],
  foot_l: [swing(-0.25, 0.25, -0.6, 0.6), stance(0.25, 1, 0.6), swing(1, 1.5, 0.6, STOP_TRAVEL), stance(1.5, 99, STOP_TRAVEL)],
};
export const PLANTED_AT_HANDOFF: Foot = 'foot_r';

function clipTracks(duration: number, root: (tau: number) => number, feet: Record<Foot, Phase[]>): Track[] {
  const times = Array.from({ length: Math.round(duration / KEY_STEP) + 1 }, (_, k) => k * KEY_STEP);
  const hips: Track = { node: 'hips', path: 'translation', times, values: times.map((t) => [0, HIPS_Y, root(t)]) };
  const foot = (name: Foot): Track => ({
    node: name, path: 'translation', times,
    values: times.map((t) => { const [y, z] = footHeightAndZ(feet[name], t); return [FEET[name], y - HIPS_Y, z - root(t)]; }),
  });
  return [hips, foot('foot_l'), foot('foot_r')];
}

export function walkerGlb(): Buffer {
  const legs = (foot: Foot): { verts: Vert[]; tris: number[] } => {
    const x = FEET[foot];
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
      { name: 'hips', t: [0, HIPS_Y, 0] },
      { name: 'spine', parent: 'hips', t: [0, 0.25, 0] },
      { name: 'foot_l', parent: 'hips', t: [FEET.foot_l, LOW - HIPS_Y, 0] },
      { name: 'foot_r', parent: 'hips', t: [FEET.foot_r, LOW - HIPS_Y, 0] },
    ],
    joints: ['hips', 'spine', 'foot_l', 'foot_r'],
    ...mesh,
    animations: { walk: clipTracks(1, walkRoot, WALK_FEET), stop: clipTracks(STOP_S, stopRoot, STOP_FEET) },
  });
}

export interface RootTravel { walkCycle: number; walkAt: (tau: number) => number; stopAt: (tau: number) => number }
export function rootTravelOf(glb: Buffer): RootTravel {
  const g = readGlb(glb);
  const hips = nodeIndex(g, 'hips');
  const horizontal = (clip: string) => {
    const c = channelsOf(g, clip).find((x) => x.node === hips && x.path === 'translation')!;
    const z0 = sampleChannel(c, 0)[2]!;
    return (tau: number): number => sampleChannel(c, tau)[2]! - z0;
  };
  const walkAt = horizontal('walk');
  return { walkCycle: walkAt(1), walkAt, stopAt: horizontal('stop') };
}

export function summedTravelAtFrame(r: RootTravel, frame: number, fps: number): number {
  const walkFrames = WALK_CYCLES * fps;
  if (frame < walkFrames) return Math.floor(frame / fps) * r.walkCycle + r.walkAt((frame % fps) / fps);
  return WALK_CYCLES * r.walkCycle + r.stopAt((frame - walkFrames) / fps);
}

export const ARM = { upper: 0.3, lower: 0.25 } as const;
export function armGlb(): Buffer {
  const mesh = merge(boxVerts([0.02, -0.02, -0.02], [0.28, 0.02, 0.02], () => [['upper', 1]]));
  return buildGlb({
    nodes: [
      { name: 'upper' },
      { name: 'lower', parent: 'upper', t: [ARM.upper, 0, 0] },
      { name: 'wrist', parent: 'lower', t: [ARM.lower, 0, 0] },
    ],
    joints: ['upper', 'lower', 'wrist'],
    ...mesh,
    animations: { bend: [{ node: 'lower', path: 'rotation', times: [0, 1, 2], values: [quat([0, 0, 1], 0), quat([0, 0, 1], 90), quat([0, 0, 1], 90)] }] },
  });
}
