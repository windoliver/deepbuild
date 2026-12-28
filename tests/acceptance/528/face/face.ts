import { GlbWriter, animationNamed, readGlb, sample } from '../../1988/glb.ts';
import { boxVerts, type V3 } from '../../526/evaluation/rig.ts';

export const SHAPES = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'X'] as const;
export type Shape = (typeof SHAPES)[number];
export const mouthOf = (shape: Shape): string => `mouth_${shape}`;
export const MOUTH_TARGETS = SHAPES.map(mouthOf);
export const TARGETS = ['blink', 'smile', ...MOUTH_TARGETS];
export const VISEME_MAP = Object.fromEntries(SHAPES.map((s) => [s, mouthOf(s)]));

export const IDLE_TIMES = [0, 1, 2, 3, 4];
export const BLINK_KEYS = [0, 0, 1, 0, 0];
export const SMILE_KEYS = [0.1, 0.2, 0.3, 0.2, 0.1];
const mouthKey = (key: number, target: number): number => 0.04 * ((key + target) % 5);
export const IDLE_KEYS: number[][] = IDLE_TIMES.map((_, k) => TARGETS.map((name, j) => (name === 'blink' ? BLINK_KEYS[k]! : name === 'smile' ? SMILE_KEYS[k]! : mouthKey(k, j))));

export const BAD_MESH = 'lower_face';

const FACE_LO: V3 = [-0.1, 1.5, -0.05];
const FACE_HI: V3 = [0.1, 1.75, 0.05];

function boxPrimitive(w: GlbWriter, lo: V3, hi: V3, targets: number): Record<string, unknown> {
  const { verts, tris } = boxVerts(lo, hi, () => []);
  const position = w.accessor(verts.map((v) => v.p), 'VEC3', 5126, true);
  const normal = w.accessor(verts.map((v) => v.n), 'VEC3');
  const indices = w.accessor(tris.map((i) => [i]), 'SCALAR', 5125);
  const moved = Array.from({ length: targets }, (_, j) => w.accessor(verts.map((_, v) => (v === 2 * j || v === 2 * j + 1 ? [0.002 * (j + 1), -0.01 * (j + 1), 0.005] : [0, 0, 0])), 'VEC3', 5126, true));
  return { attributes: { POSITION: position, NORMAL: normal }, indices, mode: 4, ...(targets > 0 ? { targets: moved.map((p) => ({ POSITION: p })) } : {}) };
}

export function faceGlb(withBadMesh = false): Buffer {
  const w = new GlbWriter();
  const meshes: Record<string, unknown>[] = [{ name: 'face', primitives: [boxPrimitive(w, FACE_LO, FACE_HI, TARGETS.length)], weights: TARGETS.map(() => 0), extras: { targetNames: TARGETS } }];
  const nodes: Record<string, unknown>[] = [{ name: 'face', mesh: 0 }];
  if (withBadMesh) {
    meshes.push({ name: BAD_MESH, primitives: [boxPrimitive(w, [-0.1, 1.3, -0.05], [0.1, 1.4, 0.05], 0), boxPrimitive(w, [-0.1, 1.4, -0.05], [0.1, 1.45, 0.05], 2), boxPrimitive(w, [-0.05, 1.45, 0], [0.05, 1.5, 0.05], 1)] });
    nodes.push({ name: BAD_MESH, mesh: 1 });
  }
  const input = w.accessor(IDLE_TIMES.map((t) => [t]), 'SCALAR', 5126, true);
  const output = w.accessor(IDLE_KEYS.flat().map((v) => [v]), 'SCALAR');
  w.json.nodes = nodes;
  w.json.scenes = [{ nodes: nodes.map((_, i) => i) }];
  w.json.meshes = meshes;
  w.json.animations = [{ name: 'idle', samplers: [{ input, output, interpolation: 'LINEAR' }], channels: [{ sampler: 0, target: { node: 0, path: 'weights' } }] }];
  w.json.asset.generator = 'deepbuild acceptance 528 face';
  return w.bytes();
}

export function idleAt(glb: Buffer, t: number): Record<string, number> {
  const channel = animationNamed(readGlb(glb), 'idle')!.find((c) => c.path === 'weights')!;
  const row = sample(channel, t);
  return Object.fromEntries(TARGETS.map((name, j) => [name, row[j]!]));
}

export const FLICKS = 705_600_000;
export const FADE_FLICKS = (60 * FLICKS) / 1000;
export interface Occurrence { t: number; shape: Shape }

export function visemePartAt(occurrences: readonly Occurrence[], t: number): Record<string, number> | null {
  const last = occurrences.filter((o) => o.t <= t).at(-1);
  if (!last || t - last.t < FADE_FLICKS || last.shape === 'X') return null;
  return Object.fromEntries(MOUTH_TARGETS.map((name) => [name, name === mouthOf(last.shape) ? 1 : 0]));
}
