import { GlbWriter, animationNamed, axisAngle, multiply, readAccessor, readGlb, worldMatrices, type Glb, type Matrix, type Vec3 } from '../1988/glb.ts';

export const TURN = 'turn';
export const TURN_SECONDS = 0.5;
export const TURN_DEGREES = 90;
export const SCALP = 'scalp';
export const HAIR = 'hair';

const CENTER: Vec3 = [0, 0.12, 0];
const RADIUS = 0.1;
const ELEVATIONS = [-20, 0, 20, 40, 60, 80];
const SEGMENTS = 16;
const HEAD_AT: Vec3 = [0, 0.08, 0];
const STRAND_POINTS = 6;
const STRAND_LENGTH = 0.03;
const BARYCENTRIC: Vec3[] = [[0.2, 0.3, 0.5], [0.5, 0.2, 0.3], [0.3, 0.5, 0.2], [0.6, 0.25, 0.15], [0.15, 0.6, 0.25], [0.25, 0.15, 0.6]];

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vec3): Vec3 => scale(a, 1 / Math.hypot(...a));

const headWeight = (degrees: number): number => (degrees >= 20 ? 1 : 0.25 + (0.75 * (degrees + 20)) / 40);

function dome(): { positions: Vec3[]; weights: number[]; triangles: [number, number, number][] } {
  const positions: Vec3[] = []; const weights: number[] = []; const triangles: [number, number, number][] = [];
  for (const e of ELEVATIONS) for (let s = 0; s < SEGMENTS; s++) {
    const phi = (e * Math.PI) / 180; const theta = (2 * Math.PI * s) / SEGMENTS;
    positions.push([RADIUS * Math.cos(phi) * Math.cos(theta), CENTER[1] + RADIUS * Math.sin(phi), RADIUS * Math.cos(phi) * Math.sin(theta)]);
    weights.push(headWeight(e));
  }
  const pole = positions.length;
  positions.push([0, CENTER[1] + RADIUS, 0]); weights.push(1);
  for (let r = 0; r + 1 < ELEVATIONS.length; r++) for (let s = 0; s < SEGMENTS; s++) {
    const a = r * SEGMENTS + s; const b = r * SEGMENTS + ((s + 1) % SEGMENTS);
    triangles.push([a, a + SEGMENTS, b], [b, a + SEGMENTS, b + SEGMENTS]);
  }
  const top = (ELEVATIONS.length - 1) * SEGMENTS;
  for (let s = 0; s < SEGMENTS; s++) triangles.push([top + s, pole, top + ((s + 1) % SEGMENTS)]);
  return { positions, weights, triangles };
}

function strandOn(corners: [Vec3, Vec3, Vec3], k: number): Vec3[] {
  const b = BARYCENTRIC[k % BARYCENTRIC.length]!;
  const root = add(add(scale(corners[0], b[0]), scale(corners[1], b[1])), scale(corners[2], b[2]));
  const out = unit(sub(root, CENTER));
  return Array.from({ length: STRAND_POINTS }, (_, j) => {
    const f = j / (STRAND_POINTS - 1);
    return add(add(root, scale(out, f * STRAND_LENGTH)), [0, -0.008 * f * f, 0]);
  });
}

export interface Head { glb: Buffer; triangles: [number, number, number][]; strands: number }

export function head(o: { hair: boolean }): Head {
  const w = new GlbWriter();
  const { positions, weights, triangles } = dome();
  const attributes = {
    POSITION: w.accessor(positions, 'VEC3', 5126, true),
    NORMAL: w.accessor(positions.map((p) => unit(sub(p, CENTER))), 'VEC3'),
    JOINTS_0: w.accessor(positions.map(() => [1, 0, 0, 0]), 'VEC4', 5123),
    WEIGHTS_0: w.accessor(weights.map((h) => [h, 1 - h, 0, 0]), 'VEC4'),
  };
  const indices = w.accessor(triangles.flat().map((i) => [i]), 'SCALAR', 5125);
  const ibm = w.accessor([[1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -HEAD_AT[0], -HEAD_AT[1], -HEAD_AT[2], 1]], 'MAT4');
  const strands = o.hair ? triangles.map((t, k) => strandOn([positions[t[0]]!, positions[t[1]]!, positions[t[2]]!], k)) : [];
  w.json.nodes = [
    { name: 'neck', children: [1] },
    { name: 'head', translation: HEAD_AT },
    { name: SCALP, mesh: 0, skin: 0 },
    ...(o.hair ? [{ name: HAIR, mesh: 1 }] : []),
  ];
  w.json.scenes = [{ nodes: o.hair ? [0, 2, 3] : [0, 2] }];
  w.json.materials = [
    { name: 'skin', pbrMetallicRoughness: { baseColorFactor: [0.85, 0.68, 0.58, 1], metallicFactor: 0, roughnessFactor: 0.6 }, doubleSided: true },
    ...(o.hair ? [{ name: HAIR, pbrMetallicRoughness: { baseColorFactor: [0.06, 0.04, 0.03, 1], metallicFactor: 0, roughnessFactor: 0.4 }, doubleSided: true }] : []),
  ];
  w.json.meshes = [
    { name: SCALP, primitives: [{ attributes, indices, mode: 4, material: 0 }] },
    ...(o.hair ? [{ name: HAIR, primitives: strands.map((points) => ({ attributes: { POSITION: w.accessor(points, 'VEC3', 5126, true) }, mode: 3, material: 1 })) }] : []),
  ];
  w.json.skins = [{ name: SCALP, joints: [0, 1], inverseBindMatrices: ibm, skeleton: 0 }];
  const input = w.accessor([[0], [TURN_SECONDS]], 'SCALAR', 5126, true);
  const output = w.accessor([axisAngle('Y', 0), axisAngle('Y', TURN_DEGREES)], 'VEC4');
  w.json.animations = [{ name: TURN, samplers: [{ input, output, interpolation: 'LINEAR' }], channels: [{ sampler: 0, target: { node: 1, path: 'rotation' } }] }];
  w.json.asset = { version: '2.0', generator: 'deepbuild acceptance 482 redraft ac2 a: the turning head' };
  return { glb: w.bytes(), triangles, strands: strands.length };
}

export function scalpAt(glb: Buffer, t: number): Vec3[] {
  const g: Glb = readGlb(glb);
  const worlds = worldMatrices(g, animationNamed(g, TURN) ?? [], t);
  const skin = g.json.skins[0]; const prim = g.json.meshes[0].primitives[0];
  const ibm = readAccessor(g, skin.inverseBindMatrices);
  const palette: Matrix[] = (skin.joints as number[]).map((node, j) => multiply(worlds.get(node)!, ibm[j]!));
  const [pos, joints, weights] = ['POSITION', 'JOINTS_0', 'WEIGHTS_0'].map((name) => readAccessor(g, prim.attributes[name])) as number[][][];
  return pos!.map((p, v) => {
    const m = new Array<number>(16).fill(0);
    joints![v]!.forEach((j, k) => { const wt = weights![v]![k]!; if (wt !== 0) palette[j]!.forEach((x, e) => { m[e]! += wt * x; }); });
    return [0, 1, 2].map((r) => m[r]! * p[0]! + m[4 + r]! * p[1]! + m[8 + r]! * p[2]! + m[12 + r]!) as Vec3;
  });
}

export function distanceToTriangle(p: Vec3, a: Vec3, b: Vec3, c: Vec3): number {
  const ab = sub(b, a); const ac = sub(c, a); const ap = sub(p, a);
  const d1 = dot(ab, ap); const d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return Math.hypot(...ap);
  const bp = sub(p, b); const d3 = dot(ab, bp); const d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return Math.hypot(...bp);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return Math.hypot(...sub(p, add(a, scale(ab, d1 / (d1 - d3)))));
  const cp = sub(p, c); const d5 = dot(ab, cp); const d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return Math.hypot(...cp);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return Math.hypot(...sub(p, add(a, scale(ac, d2 / (d2 - d6)))));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return Math.hypot(...sub(p, add(b, scale(sub(c, b), (d4 - d3) / (d4 - d3 + (d5 - d6))))));
  const denom = 1 / (va + vb + vc);
  return Math.hypot(...sub(p, add(a, add(scale(ab, vb * denom), scale(ac, vc * denom)))));
}
