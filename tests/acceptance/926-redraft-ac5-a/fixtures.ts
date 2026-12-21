import { boxVerts, buildGlb, channelsOf, merge, nodeIndex, readGlb, sampleChannel, type Channel, type Glb, type Track, type V3, type Vert } from '../526/evaluation/rig.ts';

export const FPS = 60;
export const FRAMES = 180;
export const SPAN = '3s';
export const STRIDE = 2;
export const HIPS: V3 = [0, 0.9, 0];
export const HEIGHT = 0.03;
export const SPEED = 0.05;
export const FEET = { foot_l: { x: 0.1, phase: 0 }, foot_r: { x: -0.1, phase: 0.5 } } as const;
export type Foot = keyof typeof FEET;

export const CLIPS = {
  idle: { at: [0, 0], dir: [0, 0, 0], seconds: 1 },
  forward: { at: [0, 2], dir: [0, 0, 1], seconds: 1 },
  back: { at: [0, -2], dir: [0, 0, -1], seconds: 1 },
  left: { at: [2, 0], dir: [1, 0, 0], seconds: 0.8 },
  right: { at: [-2, 0], dir: [-1, 0, 0], seconds: 0.8 },
} as const;
export type ClipName = keyof typeof CLIPS;
export const POINT = [1, 1] as const;
export const WEIGHTS: Partial<Record<ClipName, number>> = { forward: 0.5, left: 0.5 };
export const DIAGONAL: V3 = [Math.SQRT1_2, 0, Math.SQRT1_2];

const STEPS: [number, number, number][] = [[0, 0.024, 0], [0.2, 0.024, 0], [0.45, 0.032, 0], [0.65, 0.032, 1], [0.9, 0.024, 1], [1, 0.024, 1]];
function profile(v: number): { y: number; progress: number } {
  for (let k = 1; k < STEPS.length; k++) {
    const [v0, y0, p0] = STEPS[k - 1]!;
    const [v1, y1, p1] = STEPS[k]!;
    if (v <= v1) { const f = (v - v0) / (v1 - v0); return { y: y0 + (y1 - y0) * f, progress: p0 + (p1 - p0) * f }; }
  }
  return { y: STEPS[STEPS.length - 1]![1], progress: 1 };
}

function footLocal(clip: ClipName, foot: Foot, u: number): V3 {
  const { dir } = CLIPS[clip];
  const travel = clip === 'idle' ? 0 : STRIDE;
  const w = u + FEET[foot].phase;
  const { y, progress } = clip === 'idle' ? { y: 0.024, progress: 0 } : profile(w - Math.floor(w));
  const along = (Math.floor(w) + progress + 0.05 - FEET[foot].phase - u) * travel;
  return [FEET[foot].x + dir[0] * along, y - HIPS[1], dir[2] * along];
}

function footTrack(clip: ClipName, foot: Foot): Track {
  const shift = FEET[foot].phase;
  const breaks = [0, 1, ...STEPS.map(([v]) => (((v - shift) % 1) + 1) % 1)];
  const us = [...new Set(breaks.map((u) => Math.round(u * 1e9) / 1e9))].sort((a, b) => a - b);
  const seconds = CLIPS[clip].seconds;
  return { node: foot, path: 'translation', times: us.map((u) => u * seconds), values: us.map((u) => footLocal(clip, foot, u)) };
}

const hipsTrack = (clip: ClipName): Track => {
  const { dir, seconds } = CLIPS[clip];
  const travel = clip === 'idle' ? 0 : STRIDE;
  return { node: 'hips', path: 'translation', times: [0, seconds], values: [HIPS, [HIPS[0] + dir[0] * travel, HIPS[1], HIPS[2] + dir[2] * travel]] };
};

export function walkerGlb(): Buffer {
  const foot = (name: Foot): { verts: Vert[]; tris: number[] } => {
    const x = FEET[name].x;
    return boxVerts([x - 0.05, 0, -0.08], [x + 0.05, 0.06, 0.12], () => [[name, 1]]);
  };
  const mesh = merge(boxVerts([-0.15, 0.6, -0.1], [0.15, 1.3, 0.1], () => [['hips', 1]]), foot('foot_l'), foot('foot_r'));
  return buildGlb({
    nodes: [
      { name: 'hips', t: HIPS },
      { name: 'foot_l', parent: 'hips', t: [FEET.foot_l.x, 0.024 - HIPS[1], 0] },
      { name: 'foot_r', parent: 'hips', t: [FEET.foot_r.x, 0.024 - HIPS[1], 0] },
    ],
    joints: ['hips', 'foot_l', 'foot_r'],
    ...mesh,
    animations: Object.fromEntries((Object.keys(CLIPS) as ClipName[]).map((c) => [c, [hipsTrack(c), footTrack(c, 'foot_l'), footTrack(c, 'foot_r')]])),
  });
}

interface Sampled { channels: Channel[]; seconds: number; delta: V3 }
function sampledOf(g: Glb, clip: ClipName): Sampled {
  const channels = channelsOf(g, clip);
  const hips = channels.find((c) => c.node === nodeIndex(g, 'hips') && c.path === 'translation')!;
  const first = hips.values[0]!, last = hips.values[hips.values.length - 1]!;
  return { channels, seconds: hips.times[hips.times.length - 1]!, delta: [last[0]! - first[0]!, last[1]! - first[1]!, last[2]! - first[2]!] };
}
function footAt(g: Glb, s: Sampled, foot: Foot, local: number, cycles: number): V3 {
  const at = (node: string): number[] => sampleChannel(s.channels.find((c) => c.node === nodeIndex(g, node) && c.path === 'translation')!, local);
  const h = at('hips'), f = at(foot);
  return [0, 1, 2].map((i) => h[i]! + cycles * s.delta[i]! + f[i]!) as V3;
}

export type Timing = 'one_phase' | 'own_phases';
export type FootPaths = Record<Foot, V3[]>;
export function blendedFeet(glb: Buffer, timing: Timing, frames = FRAMES): FootPaths {
  const g = readGlb(glb);
  const clips = (Object.entries(WEIGHTS) as [ClipName, number][]).map(([c, w]) => ({ w, s: sampledOf(g, c) }));
  const out: FootPaths = { foot_l: [], foot_r: [] };
  for (let n = 0; n < frames; n++) {
    const t = n / FPS;
    for (const foot of Object.keys(FEET) as Foot[]) {
      const p: V3 = [0, 0, 0];
      for (const { w, s } of clips) {
        const cycles = timing === 'one_phase' ? Math.floor(t) : Math.floor(t / s.seconds);
        const local = timing === 'one_phase' ? (t - Math.floor(t)) * s.seconds : t - cycles * s.seconds;
        const q = footAt(g, s, foot, local, cycles);
        for (let i = 0; i < 3; i++) p[i] = p[i]! + w * q[i]!;
      }
      out[foot].push(p);
    }
  }
  return out;
}

export type Diff = 'back' | 'forward';
export const speedAt = (p: V3[], n: number, diff: Diff = 'back'): number => {
  const [a, b] = diff === 'back' ? (n === 0 ? [0, 1] : [n - 1, n]) : (n === p.length - 1 ? [n - 1, n] : [n, n + 1]);
  return Math.hypot(p[b]![0] - p[a]![0], p[b]![1] - p[a]![1], p[b]![2] - p[a]![2]) * FPS;
};
export interface Slide { foot: Foot; frame: number; speed: number; height: number }
export function slidesOf(paths: FootPaths, diff: Diff = 'back'): Slide[] {
  const out: Slide[] = [];
  for (const foot of Object.keys(FEET) as Foot[]) {
    const p = paths[foot];
    const sliding = (n: number): boolean => p[n]![1] < HEIGHT && speedAt(p, n, diff) > SPEED;
    for (let n = 0; n < p.length; n++) if (sliding(n) && (n === 0 || !sliding(n - 1))) out.push({ foot, frame: n, speed: speedAt(p, n, diff), height: p[n]![1] });
  }
  return out.sort((a, b) => a.frame - b.frame || a.foot.localeCompare(b.foot));
}

export const LOGIC = 'pace';
export const PHASE_PER_STEP = 1 / 60;
export const paceText = (): string => `
(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 4096))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)
    (f64.store (i32.const 4096) (f64.const ${POINT[0]}))
    (f64.store (i32.const 4104) (f64.const ${POINT[1]}))
    (f64.store (i32.const 4112) (f64.div (f64.convert_i64_s (local.get $k)) (f64.const 60)))))`;
