import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { beforeAll, expect } from 'vitest';
import { REPO, leasedBuild, tilde } from '../526/gpu/helpers.ts';
import { buildGlb, channelsOf, readGlb, sampleChannel, type NodeSpec, type Track, type V3 } from '../526/evaluation/rig.ts';
import { boxesAt } from '../527/placements/rigs.ts';
import { ITEM, LICENSE, TIMEOUT, sceneDoc, type JsonObject } from '../527/placements/helpers.ts';
import type { Channel } from '../1988/glb.ts';

export const AC5 = 'AC5 #926.5ec3ca88';
export const TWIN = 'blend2_own_phases';
export const FPS = 60;
export const SECONDS = 4;
export const FRAMES = FPS * SECONDS;
export const HEIGHT = 0.03;
export const SPEED = 0.05;
export const PLANTED_WITHIN = 0.01;
export const DIAGONAL_WITHIN_DEG = 1;
export const AT: [number, number] = [1, 1];

export const FEET = ['foot_l', 'foot_r'] as const;
export type Foot = (typeof FEET)[number];
const HIPS_Y = 0.9;
const STRIDE = 2;
const SIDE: Record<Foot, number> = { foot_l: 0.1, foot_r: -0.1 };
const LAG: Record<Foot, number> = { foot_l: 0.5, foot_r: 0 };
const GAIT: [number, number, number][] = [[0, 0, 0.031], [0.2, 0, 0.023], [0.4, 0, 0.031], [0.45, 0, 0.035], [0.95, 1, 0.035], [1, 1, 0.031]];

export const SAMPLES = {
  idle: { at: [0, 0], span: 1, way: [0, 0] },
  forward: { at: [0, 2], span: 1, way: [0, 1] },
  back: { at: [0, -2], span: 1, way: [0, -1] },
  left: { at: [2, 0], span: 1.25, way: [1, 0] },
  right: { at: [-2, 0], span: 1.25, way: [-1, 0] },
} as const;
export type ClipName = keyof typeof SAMPLES;
const NAMES = Object.keys(SAMPLES) as ClipName[];
export const WEIGHTS_AT_1_1: Record<ClipName, number> = { idle: 0, forward: 0.5, back: 0, left: 0.5, right: 0 };
export const PHASE_PER_SECOND = Math.hypot(...AT) / Math.hypot(0.5 * STRIDE, 0.5 * STRIDE);

const NODES: NodeSpec[] = [
  { name: 'hips', t: [0, HIPS_Y, 0] },
  { name: 'foot_l', parent: 'hips', t: [SIDE.foot_l, 0.031 - HIPS_Y, 0] },
  { name: 'foot_r', parent: 'hips', t: [SIDE.foot_r, 0.031 - HIPS_Y, 0] },
];

function gaitAt(w: number): { s: number; y: number } {
  const cycles = Math.floor(w);
  const u = w - cycles;
  for (let k = 0; k + 1 < GAIT.length; k++) {
    const [a, sa, ya] = GAIT[k]!;
    const [b, sb, yb] = GAIT[k + 1]!;
    if (u <= b) { const f = (u - a) / (b - a); return { s: cycles + sa + (sb - sa) * f, y: ya + (yb - ya) * f }; }
  }
  return { s: cycles + 1, y: GAIT[GAIT.length - 1]![2] };
}

function clipTracks(name: ClipName): Track[] {
  const { span, way } = SAMPLES[name];
  const hips: Track = { node: 'hips', path: 'translation', times: [0, span], values: [[0, HIPS_Y, 0], [STRIDE * way[0], HIPS_Y, STRIDE * way[1]]] };
  return [hips, ...FEET.map((foot): Track => {
    const us = [...new Set([0, 1, ...GAIT.map(([b]) => (b + LAG[foot]) % 1)])].sort((a, b) => a - b);
    return {
      node: foot, path: 'translation', times: us.map((u) => u * span),
      values: us.map((u) => {
        const { s, y } = gaitAt(u - LAG[foot]);
        const along = STRIDE * (s + LAG[foot] - u + 0.2);
        return [SIDE[foot] + along * way[0], y - HIPS_Y, along * way[1]];
      }),
    };
  })];
}

export function walkerGlb(): Buffer {
  return buildGlb({ nodes: NODES, joints: NODES.map((n) => n.name), ...boxesAt(NODES), animations: Object.fromEntries(NAMES.map((n) => [n, clipTracks(n)])) });
}

export const PILOT_WAT = `(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 4096))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)
    (f64.store (i32.const 4096) (f64.div (f64.mul (f64.convert_i64_s (local.get $k)) (f64.const ${PHASE_PER_SECOND})) (f64.const ${FPS})))
    (f64.store (i32.const 4104) (f64.const ${AT[0]}))
    (f64.store (i32.const 4112) (f64.const ${AT[1]}))))`;

const WAT = join(REPO, 'tests', 'acceptance', '544', 'wat');
const WAT_TARGET = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target', 'acceptance-926-ac5-b-wat');
export function usePilot(): () => Buffer {
  let error = '';
  let bytes: Buffer | null = null;
  beforeAll(() => {
    error = leasedBuild(['--manifest-path', join(WAT, 'Cargo.toml')], WAT, WAT_TARGET);
    if (error) return;
    const dir = mkdtempSync(join(tmpdir(), 'deep-926-wat-'));
    try {
      writeFileSync(join(dir, 'pilot.wat'), PILOT_WAT);
      const r = spawnSync(join(WAT_TARGET, 'debug', 'acceptance-544-wat'), [dir, join(dir, 'pilot.wat')], { encoding: 'utf8' });
      if (r.status === 0) bytes = readFileSync(join(dir, 'pilot.wasm'));
      else error = `#544's assembler refused the pilot program: ${tilde(r.stderr ?? '')}`;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, TIMEOUT);
  return () => { expect(error, 'the pilot program assembles with #544\'s assembler').toBe(''); return bytes!; };
}

const BLEND: JsonObject = {
  blend2: { by: ['pilot.x', 'pilot.y'], clips: NAMES.map((clip) => ({ clip, at: [...SAMPLES[clip].at] })) },
};
const linear = { type: 'f64', count: 1, interpolate: 'linear' };
export function blendDoc(rig: string, program: string): JsonObject {
  const title = 'Five clips blended at (1, 1) on one phase';
  const doc = sceneDoc({
    title, span: `${SECONDS}s`, fps: FPS, rig: { sha: rig },
    clips: Object.fromEntries(NAMES.map((n) => [n, n])),
    items: { pilot: { kind: 'logic@1', params: { program, step_rate: FPS, reads: [], writes: { phase: linear, x: linear, y: linear } } } },
    placements: { gait: { recipe: BLEND, slots: { item: ITEM }, phase: 'pilot.phase' } },
  });
  return {
    ...doc, description: `${title}: a #926 acceptance fixture.`, requires: { modules: { scene3d: '^1', logic: '^1' } },
    assets: { ...(doc['assets'] as JsonObject), pilot_program: { sha256: program, license: LICENSE } },
  };
}

export interface Pose { frame: number; hips: V3; foot_l: V3; foot_r: V3 }
type Clock = (t: number, span: number) => { local: number; cycles: number };
export const onePhase: Clock = (t, span) => {
  const phase = t * PHASE_PER_SECOND;
  const cycles = Math.floor(phase);
  return { local: (phase - cycles) * span, cycles };
};
export const ownPhases: Clock = (t, span) => {
  const cycles = Math.floor(t / span);
  return { local: t - cycles * span, cycles };
};

export function modelPoses(glb: Buffer, clock: Clock): Pose[] {
  const g = readGlb(glb);
  const index = (n: string): number => (g.json.nodes as { name: string }[]).findIndex((x) => x.name === n);
  const clips = NAMES.map((name) => {
    const channels = channelsOf(g, name);
    const of = (n: string): Channel => channels.find((c) => c.node === index(n) && c.path === 'translation')!;
    const hips = of('hips');
    const span = hips.times[hips.times.length - 1]!;
    const delta = sampleChannel(hips, span).map((v, k) => v - sampleChannel(hips, 0)[k]!);
    return { weight: WEIGHTS_AT_1_1[name], span, hips, delta, feet: { foot_l: of('foot_l'), foot_r: of('foot_r') } };
  });
  return Array.from({ length: FRAMES }, (_, frame) => {
    const sum = (part: (c: (typeof clips)[number], local: number) => number[]): V3 => clips.reduce<V3>((acc, c) => {
      const { local, cycles } = clock(frame / FPS, c.span);
      const v = part(c, local).map((x, k) => x + cycles * c.delta[k]!);
      return [acc[0] + c.weight * v[0]!, acc[1] + c.weight * v[1]!, acc[2] + c.weight * v[2]!];
    }, [0, 0, 0]);
    const hips = sum((c, local) => sampleChannel(c.hips, local));
    const foot = (f: Foot): V3 => sum((c, local) => sampleChannel(c.hips, local).map((x, k) => x + sampleChannel(c.feet[f], local)[k]!));
    return { frame, hips, foot_l: foot('foot_l'), foot_r: foot('foot_r') };
  });
}

const DEG = 180 / Math.PI;
const DIAGONAL: [number, number] = [AT[0] / Math.hypot(...AT), AT[1] / Math.hypot(...AT)];
export function judge(poses: readonly Pose[]): string[] {
  const out: string[] = [];
  const first = poses[0]!.hips;
  let travelled = false;
  for (const p of poses) {
    const [dx, dz] = [p.hips[0] - first[0], p.hips[2] - first[2]];
    const len = Math.hypot(dx, dz);
    if (len < 0.01) continue;
    travelled = true;
    const off = Math.acos(Math.min(1, (dx * DIAGONAL[0] + dz * DIAGONAL[1]) / len)) * DEG;
    if (!(off <= DIAGONAL_WITHIN_DEG)) out.push(`the root at frame ${p.frame} is ${len.toFixed(4)} m from frame ${poses[0]!.frame}, heading ${off.toFixed(3)}° off the diagonal (+x, +z)`);
  }
  if (!travelled) out.push(`the root never travels 1 cm from frame ${poses[0]!.frame} in ${poses.length} frames`);
  for (const foot of FEET) {
    let plant: Pose | null = null;
    let told = false;
    for (const p of poses) {
      if (!(p[foot][1] < HEIGHT)) { plant = null; continue; }
      if (!plant) { plant = p; told = false; continue; }
      const d = Math.hypot(...p[foot].map((x, k) => x - plant![foot][k]!));
      if (!told && !(d <= PLANTED_WITHIN)) {
        out.push(`${foot} at frame ${p.frame} is ${d.toFixed(4)} m from where it planted at frame ${plant.frame}, below ${HEIGHT} m all the way`);
        told = true;
      }
    }
  }
  return out;
}

export function slideFrames(poses: readonly Pose[]): string[] {
  return FEET.flatMap((foot) => poses.slice(1).flatMap((p, k) => {
    const speed = Math.hypot(...p[foot].map((x, i) => x - poses[k]![foot][i]!)) * FPS;
    return p[foot][1] < HEIGHT && speed > SPEED ? [`${foot}@${p.frame}`] : [];
  }));
}
