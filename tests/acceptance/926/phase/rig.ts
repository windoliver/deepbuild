import { boxVerts, buildGlb, channelsOf, merge, readGlb, sampleChannel, type NodeSpec, type Track, type V3, type Vert } from '../../526/evaluation/rig.ts';
import type { Channel } from '../../1988/glb.ts';

export type { V3 };

export const FEET = ['foot_l', 'foot_r'] as const;
type Foot = (typeof FEET)[number];
export const BONES = ['hips', ...FEET] as const;
export type Bone = (typeof BONES)[number];
type ClipName = 'walk' | 'run';

const HIPS_Y = 0.9;
const SIDE: Record<Foot, number> = { foot_l: 0.1, foot_r: -0.1 };
export const BIND_FOOT_Y = 0.02;
export const CLIPS: Record<ClipName, { span: number; travel: number }> = { walk: { span: 1, travel: 1.4 }, run: { span: 0.75, travel: 2.8 } };
export const SPEED = 2.1;
export const STEP_RATE = 60;
export const FPS = 60;
const FLICKS = 705_600_000;
export const frameFlicks = (n: number): number => (n * FLICKS) / FPS;
export const PLANT_HEIGHT = 0.03;
export const PLANT_SPEED = 0.05;

const NODES: NodeSpec[] = [
  { name: 'hips', t: [0, HIPS_Y, 0] },
  { name: 'foot_l', parent: 'hips', t: [SIDE.foot_l, BIND_FOOT_Y - HIPS_Y, 0] },
  { name: 'foot_r', parent: 'hips', t: [SIDE.foot_r, BIND_FOOT_Y - HIPS_Y, 0] },
];
export const BIND: Record<Bone, V3> = { hips: [0, HIPS_Y, 0], foot_l: [SIDE.foot_l, BIND_FOOT_Y, 0], foot_r: [SIDE.foot_r, BIND_FOOT_Y, 0] };

type Knot = [number, number, number];
const knotsOf = (foot: Foot, travel: number): Knot[] => {
  const s = travel / 4;
  return foot === 'foot_r'
    ? [[0, s, 0.032], [0.25, 0, 0.026], [0.5, -s, 0.032], [0.75, 0, 0.12], [1, s, 0.032]]
    : [[0, -s, 0.032], [0.25, 0, 0.12], [0.5, s, 0.032], [0.75, 0, 0.026], [1, -s, 0.032]];
};
const footTrack = (foot: Foot, clip: ClipName): Track => {
  const knots = knotsOf(foot, CLIPS[clip].travel);
  return { node: foot, path: 'translation', times: knots.map(([p]) => p * CLIPS[clip].span), values: knots.map(([, z, h]) => [SIDE[foot], h - HIPS_Y, z]) };
};

function bodyOf(): { verts: Vert[]; tris: number[] } {
  const torso = boxVerts([-0.15, HIPS_Y - 0.1, -0.1], [0.15, HIPS_Y + 0.5, 0.1], () => [['hips', 1]]);
  const legs = FEET.map((foot) => boxVerts([SIDE[foot] - 0.035, BIND_FOOT_Y + 0.03, -0.035], [SIDE[foot] + 0.035, HIPS_Y - 0.1, 0.035], (c) => [[c[1] > 0.5 ? 'hips' : foot, 1]]));
  const feet = FEET.map((foot) => boxVerts([SIDE[foot] - 0.05, BIND_FOOT_Y - 0.02, -0.06], [SIDE[foot] + 0.05, BIND_FOOT_Y + 0.03, 0.14], () => [[foot, 1]]));
  return merge(torso, ...legs, ...feet);
}

export function bipedGlb(): Buffer {
  return buildGlb({
    nodes: NODES, joints: NODES.map((n) => n.name), ...bodyOf(),
    animations: { walk: FEET.map((f) => footTrack(f, 'walk')), run: FEET.map((f) => footTrack(f, 'run')) },
  });
}

interface Clip { span: number; feet: Record<Foot, Channel> }
function clipOf(glb: Buffer, name: ClipName): Clip {
  const g = readGlb(glb);
  const index = (n: string): number => (g.json.nodes as { name: string }[]).findIndex((x) => x.name === n);
  const channels = channelsOf(g, name);
  const of = (foot: Foot): Channel => channels.find((c) => c.node === index(foot) && c.path === 'translation')!;
  const feet = { foot_l: of('foot_l'), foot_r: of('foot_r') };
  return { span: Math.max(...FEET.map((f) => feet[f].times[feet[f].times.length - 1]!)), feet };
}
export type Rig = Record<ClipName, Clip>;
export const rigOf = (glb: Buffer): Rig => ({ walk: clipOf(glb, 'walk'), run: clipOf(glb, 'run') });

const RUN_WEIGHT = (SPEED - CLIPS.walk.travel) / (CLIPS.run.travel - CLIPS.walk.travel);
const WALK_WEIGHT = 1 - RUN_WEIGHT;
const phaseAt = (k: number): number => (k * (SPEED / (WALK_WEIGHT * CLIPS.walk.travel + RUN_WEIGHT * CLIPS.run.travel))) / STEP_RATE;
export const NAN_FROM = 300;
export const NAN_TO = 310;
export const drawnPhaseAt = (n: number): number => phaseAt(Math.max(0, n - 1));
export const storedPhaseAt = (n: number): number => phaseAt(n);

type Timing = (clip: Clip, n: number) => number;
export const byPhase = (phase: (n: number) => number): Timing => (clip, n) => { const p = phase(n); return (p - Math.floor(p)) * clip.span; };
export const byTime: Timing = (clip, n) => { const t = n / FPS; return t - Math.floor(t / clip.span) * clip.span; };

const travelAt = (n: number): number => (SPEED * n) / FPS;
export function boneWorld(rig: Rig, timing: Timing, travels: boolean, bone: Bone, n: number): V3 {
  const z = travels ? travelAt(n) : 0;
  if (bone === 'hips') return [0, HIPS_Y, z];
  const base = NODES.find((x) => x.name === bone)!.t!;
  const walk = sampleChannel(rig.walk.feet[bone], timing(rig.walk, n));
  const run = sampleChannel(rig.run.feet[bone], timing(rig.run, n));
  const local = [0, 1, 2].map((i) => base[i]! + WALK_WEIGHT * (walk[i]! - base[i]!) + RUN_WEIGHT * (run[i]! - base[i]!));
  return [local[0]!, HIPS_Y + local[1]!, z + local[2]!];
}

interface Slide { foot: Foot; frame: number }
export function slidesOf(rig: Rig, timing: Timing, frames: number): Slide[] {
  const out: Slide[] = [];
  for (const foot of FEET) {
    const at = Array.from({ length: frames }, (_, n) => boneWorld(rig, timing, true, foot, n));
    const speed = (a: number, b: number): number => Math.hypot(at[b]![0] - at[a]![0], at[b]![1] - at[a]![1], at[b]![2] - at[a]![2]) * FPS;
    for (let n = 0; n < frames; n++) {
      const back = n > 0 ? speed(n - 1, n) : 0;
      const ahead = n + 1 < frames ? speed(n, n + 1) : 0;
      if (at[n]![1] < PLANT_HEIGHT && Math.max(back, ahead) > PLANT_SPEED) out.push({ foot, frame: n });
    }
  }
  return out;
}
