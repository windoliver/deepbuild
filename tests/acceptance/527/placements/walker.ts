import { buildGlb, channelsOf, readGlb, sampleChannel, type NodeSpec, type Track, type V3 } from '../../526/evaluation/rig.ts';
import { RefCurve, bezD1, bezD2, bezPoint, dot, length, scale, sub, type Bez } from '../../441/reference.ts';
import type { Channel } from '../../1988/glb.ts';
import type { JsonObject } from './helpers.ts';
import { boxesAt } from './rigs.ts';

export const FEET = ['foot_l', 'foot_r'] as const;
export type Foot = (typeof FEET)[number];
export const HIPS_Y = 0.9;
export const WALK_SPEED = 1.5;
export const WALK_CYCLE_S = 1;
export const WALK_REPEATS = 3;
export const STOP_SPAN_S = 2.2;
export const STOP_TRAVEL = 1.5;
export const PATH_LENGTH = 6;
export const PLANT_HEIGHT = 0.03;
export const PLANT_SPEED = 0.05;

const NODES: NodeSpec[] = [
  { name: 'hips', t: [0, HIPS_Y, 0] },
  { name: 'foot_l', parent: 'hips', t: [0.1, 0.026 - HIPS_Y, 0] },
  { name: 'foot_r', parent: 'hips', t: [-0.1, 0.026 - HIPS_Y, 0] },
];

type Key = [number, number, number];
const SIDE: Record<Foot, number> = { foot_l: 0.1, foot_r: -0.1 };
const WALK_FEET: Record<Foot, Key[]> = {
  foot_r: [[0, 0.45, 0.032], [0.3, 0.45, 0.026], [0.6, 0.45, 0.032], [0.8, 1.2, 0.12], [1, 1.95, 0.032]],
  foot_l: [[0, -0.45, 0.032], [0.2, 0.3, 0.12], [0.4, 1.05, 0.032], [0.7, 1.05, 0.026], [1, 1.05, 0.032]],
};
const STOP_FEET: Record<Foot, Key[]> = {
  foot_r: [[0, 0.45, 0.032], [0.3, 0.45, 0.026], [0.9, 0.45, 0.026], [1.2, 0.45, 0.032], [1.4, 1, 0.12], [1.6, 1.55, 0.032], [1.9, 1.55, 0.026], [2.2, 1.55, 0.026]],
  foot_l: [[0, -0.45, 0.032], [0.2, 0.375, 0.12], [0.4, 1.2, 0.032], [0.7, 1.2, 0.026], [2.2, 1.2, 0.026]],
};
const stopRoot = (tau: number): number => (tau >= 2 ? STOP_TRAVEL : WALK_SPEED * tau - 0.375 * tau * tau);
const walkRoot = (tau: number): number => WALK_SPEED * tau;

const lerpKeys = (keys: readonly Key[], tau: number): [number, number] => {
  if (tau <= keys[0]![0]) return [keys[0]![1], keys[0]![2]];
  for (let k = 0; k + 1 < keys.length; k++) {
    const [a, za, ya] = keys[k]!;
    const [b, zb, yb] = keys[k + 1]!;
    if (tau <= b) { const f = (tau - a) / (b - a); return [za + (zb - za) * f, ya + (yb - ya) * f]; }
  }
  const last = keys[keys.length - 1]!;
  return [last[1], last[2]];
};

function clipTracks(feet: Record<Foot, Key[]>, root: (tau: number) => number, rootTimes: number[]): Track[] {
  const hips: Track = { node: 'hips', path: 'translation', times: rootTimes, values: rootTimes.map((t) => [0, HIPS_Y, root(t)]) };
  return [hips, ...FEET.map((foot): Track => {
    const times = [...new Set([...rootTimes, ...feet[foot].map((k) => k[0])])].sort((a, b) => a - b);
    return {
      node: foot, path: 'translation', times,
      values: times.map((t) => { const [z, y] = lerpKeys(feet[foot], t); return [SIDE[foot], y - HIPS_Y, z - root(t)]; }),
    };
  })];
}

export function walkerGlb(): Buffer {
  const stopGrid = Array.from({ length: Math.round(STOP_SPAN_S / 0.05) + 1 }, (_, k) => Math.round(k * 5) / 100);
  return buildGlb({
    nodes: NODES, joints: NODES.map((n) => n.name), ...boxesAt(NODES),
    animations: { walk: clipTracks(WALK_FEET, walkRoot, [0, WALK_CYCLE_S]), stop: clipTracks(STOP_FEET, stopRoot, stopGrid) },
  });
}

export interface Clip { hips: Channel; feet: Record<Foot, Channel>; span: number }
export function clipOf(glb: Buffer, name: 'walk' | 'stop'): Clip {
  const g = readGlb(glb);
  const index = (n: string): number => (g.json.nodes as { name: string }[]).findIndex((x) => x.name === n);
  const channels = channelsOf(g, name);
  const of = (n: string): Channel => channels.find((c) => c.node === index(n) && c.path === 'translation')!;
  const hips = of('hips');
  return { hips, feet: { foot_l: of('foot_l'), foot_r: of('foot_r') }, span: hips.times[hips.times.length - 1]! };
}
export const rootTravel = (clip: Clip, tau: number): number => sampleChannel(clip.hips, tau)[2]! - clip.hips.values[0]![2]!;

function pathBez(): Bez {
  const radius = 30;
  const theta = 0.2;
  const k = (4 / 3) * Math.tan(theta / 4) * radius;
  const end: V3 = [radius * (1 - Math.cos(theta)), 0, radius * Math.sin(theta)];
  const heading: V3 = [Math.sin(theta), 0, Math.cos(theta)];
  const raw: Bez = [[0, 0, 0], [0, 0, k], sub(end, scale(heading, k)), end];
  const s = PATH_LENGTH / new RefCurve([raw]).L;
  return raw.map((p) => scale(p, s)) as Bez;
}
export const PATH = new RefCurve([pathBez()]);
export const pathItem = (): JsonObject => {
  const [p0, p1, p2, p3] = PATH.spans[0]!;
  return { kind: 'curve@1', params: { points: [p0, p3], mode: 'bezier', handles: { in: [[0, 0, 0], sub(p2, p3)], out: [sub(p1, p0), [0, 0, 0]] } } };
};
export const PATH_END: V3 = PATH.spans[0]![3];

export function placedAt(s: number): { at: V3; heading: V3 } {
  const { span, t } = PATH.locateS(Math.min(Math.max(s, 0), PATH.L));
  const d = bezD1(PATH.spans[span]!, t);
  const n = length(d);
  return { at: bezPoint(PATH.spans[span]!, t), heading: [d[0] / n, d[1] / n, d[2] / n] };
}

export function arcLengthOf(p: V3): number {
  const span = PATH.spans[0]!;
  let best = 0;
  let near = Infinity;
  for (let i = 0; i <= 600; i++) {
    const d = length(sub(bezPoint(span, i / 600), p));
    if (d < near) { near = d; best = i / 600; }
  }
  let t = best;
  for (let it = 0; it < 30; it++) {
    const off = sub(bezPoint(span, t), p);
    const d1 = bezD1(span, t);
    const d2 = bezD2(span, t);
    const step = dot(off, d1) / (dot(d1, d1) + dot(off, d2));
    t = Math.min(1, Math.max(0, t - step));
    if (Math.abs(step) < 1e-15) break;
  }
  return PATH.arc(0, 0, t);
}

export interface Leg { clip: Clip; start: number; rate: number; repeats: number; travelAt: (t: number) => number }
export const legSpan = (leg: Leg): number => (leg.clip.span * leg.repeats) / leg.rate;
export function localTime(leg: Leg, t: number): number {
  const u = (t - leg.start) * leg.rate;
  const last = leg.repeats - 1;
  const cycle = Math.min(last, Math.floor(u / leg.clip.span));
  return u - cycle * leg.clip.span;
}
export const activeLeg = (legs: readonly Leg[], t: number): Leg | undefined => legs.find((l) => t >= l.start && t < l.start + legSpan(l));

export function footWorld(legs: readonly Leg[], t: number, foot: Foot): V3 | null {
  const leg = activeLeg(legs, t);
  if (!leg) return null;
  const tau = localTime(leg, t);
  const local = sampleChannel(leg.clip.feet[foot], tau);
  const hipsY = sampleChannel(leg.clip.hips, tau)[1]!;
  const { at, heading } = placedAt(leg.travelAt(t));
  const [x, y, z] = [local[0]!, hipsY + local[1]!, local[2]!];
  return [at[0] + x * heading[2] + z * heading[0], at[1] + y, at[2] - x * heading[0] + z * heading[2]];
}

export interface Slide { foot: Foot; frame: number; speed: number; height: number }
export function slidesOf(legs: readonly Leg[], fps: number, frames: number): Slide[] {
  const out: Slide[] = [];
  for (const foot of FEET) {
    const at = Array.from({ length: frames }, (_, n) => footWorld(legs, n / fps, foot));
    for (let n = 1; n < frames; n++) {
      const [a, b] = [at[n - 1], at[n]];
      if (!a || !b) continue;
      const speed = length(sub(b, a)) * fps;
      if (b[1] < PLANT_HEIGHT && speed > PLANT_SPEED) out.push({ foot, frame: n, speed, height: b[1] });
    }
  }
  return out;
}

export function fromClip(clip: Clip, start: number, repeats: number, from: number): Leg {
  const cycleTravel = rootTravel(clip, clip.span);
  const travelAt = (t: number): number => {
    const cycle = Math.min(repeats - 1, Math.floor((t - start) / clip.span));
    return from + cycle * cycleTravel + rootTravel(clip, t - start - cycle * clip.span);
  };
  return { clip, start, rate: 1, repeats, travelAt };
}
export function atSpeed(clip: Clip, start: number, repeats: number, from: number, speed: number): Leg {
  const rate = speed / (rootTravel(clip, clip.span) / clip.span);
  return { clip, start, rate, repeats, travelAt: (t: number): number => from + speed * (t - start) };
}
