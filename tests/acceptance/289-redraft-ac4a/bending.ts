import { GlbWriter, axisAngle, type Vec3 } from '../1988/glb.ts';

const HEIGHT = 1;
const RADIUS = 0.12;
const RINGS = 16;
const SIDES = 12;
const ELBOW = HEIGHT / 2;
const BEND_DEG = 80;
export const CLIP = 'bend';
export const NODE = 'bar';
export const STRAIGHT_S = 0;
export const BENT_S = 0.5;
const TIMES = [STRAIGHT_S, BENT_S, 1];

interface Bar { positions: Vec3[]; normals: Vec3[]; triangles: number[]; upper: number[] }

function bar(): Bar {
  const out: Bar = { positions: [], normals: [], triangles: [], upper: [] };
  for (let r = 0; r <= RINGS; r++) for (let s = 0; s < SIDES; s++) {
    const a = (2 * Math.PI * s) / SIDES;
    const y = (HEIGHT * r) / RINGS;
    out.positions.push([RADIUS * Math.cos(a), y, RADIUS * Math.sin(a)]);
    out.normals.push([Math.cos(a), 0, Math.sin(a)]);
    out.upper.push(Math.min(1, Math.max(0, (y - ELBOW) / 0.25 + 0.5)));
  }
  for (let r = 0; r < RINGS; r++) for (let s = 0; s < SIDES; s++) {
    const p = r * SIDES + s; const q = r * SIDES + ((s + 1) % SIDES);
    out.triangles.push(p, p + SIDES, q, q, p + SIDES, q + SIDES);
  }
  return out;
}

function shape(w: GlbWriter, b: Bar): { attributes: Record<string, number>; indices: number } {
  return {
    attributes: { POSITION: w.accessor(b.positions, 'VEC3', 5126, true), NORMAL: w.accessor(b.normals, 'VEC3') },
    indices: w.accessor(b.triangles.map((i) => [i]), 'SCALAR', 5125),
  };
}

function bends(w: GlbWriter, target: { node: number; path: string }, values: number[][], type: string): void {
  const input = w.accessor(TIMES.map((t) => [t]), 'SCALAR', 5126, true);
  w.json.animations = [{ name: CLIP, samplers: [{ input, output: w.accessor(values, type), interpolation: 'LINEAR' }], channels: [{ sampler: 0, target }] }];
}

export function skinnedBar(): Buffer {
  const b = bar(); const w = new GlbWriter();
  const { attributes, indices } = shape(w, b);
  attributes['JOINTS_0'] = w.accessor(b.positions.map(() => [0, 1, 0, 0]), 'VEC4', 5123);
  attributes['WEIGHTS_0'] = w.accessor(b.upper.map((u) => [1 - u, u, 0, 0]), 'VEC4');
  const inverseBindMatrices = w.accessor([0, -ELBOW].map((y) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, y, 0, 1]), 'MAT4');
  w.json.nodes = [{ name: 'upper_arm', children: [1] }, { name: 'forearm', translation: [0, ELBOW, 0] }, { name: NODE, mesh: 0, skin: 0 }];
  w.json.scenes = [{ nodes: [0, 2] }];
  w.json.meshes = [{ name: 'bar', primitives: [{ attributes, indices, mode: 4 }] }];
  w.json.skins = [{ name: 'bar', joints: [0, 1], skeleton: 0, inverseBindMatrices }];
  bends(w, { node: 1, path: 'rotation' }, [0, BEND_DEG, BEND_DEG].map((d) => axisAngle('Z', d)), 'VEC4');
  return w.bytes();
}

function towardBent([x, y]: Vec3, upper: number): Vec3 {
  const a = (BEND_DEG * Math.PI) / 180; const h = y - ELBOW;
  return [upper * (x * Math.cos(a) - h * Math.sin(a) - x), upper * (x * Math.sin(a) + h * Math.cos(a) - h), 0];
}

export function morphedBar(): Buffer {
  const b = bar(); const w = new GlbWriter();
  const { attributes, indices } = shape(w, b);
  const targets = [{ POSITION: w.accessor(b.positions.map((p, v) => towardBent(p, b.upper[v]!)), 'VEC3', 5126, true) }];
  w.json.nodes = [{ name: NODE, mesh: 0 }];
  w.json.scenes = [{ nodes: [0] }];
  w.json.meshes = [{ name: 'bar', primitives: [{ attributes, indices, mode: 4, targets }], weights: [0], extras: { targetNames: ['bent'] } }];
  bends(w, { node: 0, path: 'weights' }, [[0], [1], [1]], 'SCALAR');
  return w.bytes();
}
