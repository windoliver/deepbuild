import { GlbWriter, animationNamed, axisAngle, multiply, readAccessor, readGlb, worldMatrices, type Glb, type Vec3 } from '../../1988/glb.ts';

export const CLIP = 'turn';
export const TURN_S = 0.5;
export const TURN_DEG = 90;
export const CENTER: Vec3 = [0, 0.12, 0];
export const RADIUS = 0.1;
const NECK: Vec3 = [0, 0, 0];
const HEAD_JOINT: Vec3 = [0, 0.05, 0];
const HAIRLINE_DEG = 20;
const STRAND_LENGTH = 0.1;

export interface HeadSpec { columns: number; scalpRows: number; faceRows: number; rigidScalp?: boolean; strands?: { count: number; points: number }; cards?: number }
export interface Binding { triangle: [number, number, number]; bary: Vec3 }
export interface Head {
  glb: Buffer;
  vertices: number;
  scalp: { positions: Vec3[]; joints: number[][]; weights: number[][] };
  bindings: Binding[];
  cards: number;
}

const rad = (d: number): number => (d * Math.PI) / 180;
const f32 = (v: number[]): Vec3 => [Math.fround(v[0]!), Math.fround(v[1]!), Math.fround(v[2]!)];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => scale(a, 1 / Math.hypot(...a));

const sphereDir = (latDeg: number, lonDeg: number): Vec3 => {
  const p = rad(latDeg); const t = rad(lonDeg);
  return [Math.cos(p) * Math.cos(t), Math.sin(p), -Math.cos(p) * Math.sin(t)];
};
const onHead = (latDeg: number, lonDeg: number, lift = 0): Vec3 => add(CENTER, scale(sphereDir(latDeg, lonDeg), RADIUS + lift));

const SIN_HAIRLINE = Math.sin(rad(HAIRLINE_DEG));
const CHIN = -0.6;
function headWeight(y: number, rigidScalp: boolean): number {
  const s = Math.max(-1, Math.min(1, (y - CENTER[1]) / RADIUS));
  if (rigidScalp) return Math.fround(s >= CHIN ? 1 : (s + 1) / (CHIN + 1));
  return Math.fround(s >= SIN_HAIRLINE ? 0.5 + (0.5 * (s - SIN_HAIRLINE)) / (1 - SIN_HAIRLINE) : (0.5 * (s + 1)) / (SIN_HAIRLINE + 1));
}
const weightsOf = (part: Part, rigidScalp: boolean): number[][] => part.positions.map((p) => { const h = headWeight(p[1], rigidScalp); return [Math.fround(1 - h), h, 0, 0]; });
function facing(part: Part, a: number, b: number, c: number, outward: Vec3): void {
  const [pa, pb, pc] = [a, b, c].map((i) => part.positions[i]!) as [Vec3, Vec3, Vec3];
  part.triangles.push(dot(cross(sub(pb, pa), sub(pc, pa)), outward) >= 0 ? [a, b, c] : [a, c, b]);
}

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const nose = (lat: number, lon: number): number => {
  const d = Math.acos(Math.max(-1, Math.min(1, dot(sphereDir(lat, lon), sphereDir(-5, 270)))));
  return 0.02 * Math.exp(-((d / rad(14)) ** 2));
};

interface Part { positions: Vec3[]; normals: Vec3[]; uvs: number[][]; triangles: [number, number, number][] }

function cap(spec: HeadSpec, upper: boolean): Part {
  const c = spec.columns; const rows = upper ? spec.scalpRows : spec.faceRows;
  const part: Part = { positions: [], normals: [], uvs: [], triangles: [] };
  const latOf = (i: number): number => (upper ? HAIRLINE_DEG + (i * (90 - HAIRLINE_DEG)) / rows : HAIRLINE_DEG - (i * (90 + HAIRLINE_DEG)) / rows);
  for (let i = 0; i < rows; i++) for (let k = 0; k < c; k++) {
    const lat = latOf(i); const lon = (360 * k) / c;
    part.positions.push(f32(onHead(lat, lon, upper ? 0 : nose(lat, lon)))); part.normals.push(f32(sphereDir(lat, lon))); part.uvs.push([k / c, (lat + 90) / 180]);
  }
  part.positions.push(f32(onHead(upper ? 90 : -90, 0))); part.normals.push([0, upper ? 1 : -1, 0]); part.uvs.push([0.5, upper ? 1 : 0]);
  const pole = rows * c;
  const at = (i: number, k: number): number => i * c + (k % c);
  for (let i = 0; i + 1 < rows; i++) for (let k = 0; k < c; k++) {
    if (upper) part.triangles.push([at(i, k), at(i, k + 1), at(i + 1, k + 1)], [at(i, k), at(i + 1, k + 1), at(i + 1, k)]);
    else part.triangles.push([at(i + 1, k), at(i + 1, k + 1), at(i, k + 1)], [at(i + 1, k), at(i, k + 1), at(i, k)]);
  }
  for (let k = 0; k < c; k++) {
    if (upper) part.triangles.push([at(rows - 1, k), at(rows - 1, k + 1), pole]);
    else part.triangles.push([pole, at(rows - 1, k + 1), at(rows - 1, k)]);
  }
  return part;
}

function cardStrips(count: number): Part {
  const part: Part = { positions: [], normals: [], uvs: [], triangles: [] };
  const rings = [80, 65, 50, 35];
  const perRing = Math.ceil(count / rings.length);
  for (let n = 0; n < count; n++) {
    const lat = rings[Math.floor(n / perRing)]!;
    const front = lat < 60 ? 110 : 0;
    const lon = 270 + front / 2 + ((360 - front) * ((n % perRing) + 0.5)) / perRing;
    const base = part.positions.length;
    for (let s = 0; s <= 4; s++) {
      const along = s / 4; const at = lat - 45 * along; const lift = 0.003 + 0.012 * along;
      const center = onHead(at, lon, lift); const n0 = sphereDir(at, lon);
      const across = unit(cross(n0, sphereDir(at - 1, lon)));
      for (const side of [-1, 1]) {
        part.positions.push(f32(add(center, scale(across, 0.0125 * side)))); part.normals.push(f32(n0)); part.uvs.push([along, (side + 1) / 2]);
      }
      if (s > 0) {
        const p = base + (s - 1) * 2;
        facing(part, p, p + 1, p + 3, n0); facing(part, p, p + 3, p + 2, n0);
      }
    }
  }
  return part;
}

function boundsOf(rows: Vec3[]): { min: number[]; max: number[] } {
  const min = [Infinity, Infinity, Infinity]; const max = [-Infinity, -Infinity, -Infinity];
  for (const r of rows) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k]!, r[k]!); max[k] = Math.max(max[k]!, r[k]!); }
  return { min, max };
}

function positionAccessor(w: GlbWriter, rows: Vec3[]): number {
  const a = w.accessor(rows, 'VEC3');
  Object.assign(w.json.accessors[a], boundsOf(rows));
  return a;
}

function skinnedPrimitive(w: GlbWriter, part: Part, weights: number[][]): object {
  return {
    attributes: {
      POSITION: positionAccessor(w, part.positions), NORMAL: w.accessor(part.normals, 'VEC3'), TEXCOORD_0: w.accessor(part.uvs, 'VEC2'),
      JOINTS_0: w.accessor(part.positions.map(() => [0, 1, 0, 0]), 'VEC4', 5123), WEIGHTS_0: w.accessor(weights, 'VEC4'),
    },
    indices: w.accessor(part.triangles.flat().map((i) => [i]), 'SCALAR', 5125), mode: 4,
  };
}

function strandLines(scalp: Part, count: number, points: number): { positions: Vec3[]; indices: number[][]; bindings: Binding[] } {
  const random = seeded(482);
  const positions: Vec3[] = []; const indices: number[][] = []; const bindings: Binding[] = [];
  for (let s = 0; s < count; s++) {
    const triangle = scalp.triangles[Math.floor((s * scalp.triangles.length) / count)]!;
    const raw = [0.15 + 0.7 * random(), 0.15 + 0.7 * random(), 0.15 + 0.7 * random()];
    const total = raw[0]! + raw[1]! + raw[2]!;
    const bary: Vec3 = [raw[0]! / total, raw[1]! / total, raw[2]! / total];
    const [a, b, c] = triangle.map((i) => scalp.positions[i]!) as [Vec3, Vec3, Vec3];
    const root = add(add(scale(a, bary[0]), scale(b, bary[1])), scale(c, bary[2]));
    const normal = unit(cross(sub(b, a), sub(c, a)));
    const fall = unit(add(scale(normal, 0.2), [0, -0.6, -1]));
    const first = positions.length;
    for (let k = 0; k < points; k++) {
      const u = k / (points - 1);
      positions.push(f32(add(root, add(scale(normal, STRAND_LENGTH * 0.45 * u), scale(fall, STRAND_LENGTH * 0.9 * u * u)))));
      if (k > 0) indices.push([first + k - 1], [first + k]);
    }
    bindings.push({ triangle, bary });
  }
  return { positions, indices, bindings };
}

export function head(spec: HeadSpec): Head {
  const w = new GlbWriter();
  const rigid = spec.rigidScalp ?? false;
  const face = cap(spec, false); const scalp = cap(spec, true);
  const scalpWeights = weightsOf(scalp, rigid);
  const meshes: object[] = [
    { name: 'face', primitives: [skinnedPrimitive(w, face, weightsOf(face, rigid))] },
    { name: 'scalp', primitives: [skinnedPrimitive(w, scalp, scalpWeights)] },
  ];
  const nodes: object[] = [
    { name: 'neck', translation: NECK, children: [1] },
    { name: 'head', translation: sub(HEAD_JOINT, NECK) },
    { name: 'face', mesh: 0, skin: 0 },
    { name: 'scalp', mesh: 1, skin: 0 },
  ];
  let bindings: Binding[] = [];
  if (spec.strands) {
    const lines = strandLines(scalp, spec.strands.count, spec.strands.points);
    bindings = lines.bindings;
    meshes.push({ name: 'hair', primitives: [{ attributes: { POSITION: positionAccessor(w, lines.positions) }, indices: w.accessor(lines.indices, 'SCALAR', 5125), mode: 1 }] });
    nodes.push({ name: 'hair', mesh: meshes.length - 1 });
  }
  if (spec.cards) {
    const cards = cardStrips(spec.cards);
    meshes.push({ name: 'cards', primitives: [skinnedPrimitive(w, cards, weightsOf(cards, rigid))] });
    nodes.push({ name: 'cards', mesh: meshes.length - 1, skin: 0 });
  }
  w.json.nodes = nodes;
  w.json.meshes = meshes;
  w.json.scenes = [{ nodes: [0, ...nodes.slice(2).map((_, i) => i + 2)] }];
  const ibm = w.accessor([NECK, HEAD_JOINT].map((j) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -j[0], -j[1], -j[2], 1]), 'MAT4');
  w.json.skins = [{ name: 'head', joints: [0, 1], inverseBindMatrices: ibm, skeleton: 0 }];
  const input = w.accessor([[0], [TURN_S]], 'SCALAR', 5126, true);
  const output = w.accessor([axisAngle('Y', 0), axisAngle('Y', TURN_DEG)], 'VEC4');
  w.json.animations = [{ name: CLIP, samplers: [{ input, output, interpolation: 'LINEAR' }], channels: [{ sampler: 0, target: { node: 1, path: 'rotation' } }] }];
  w.json.asset = { version: '2.0', generator: 'deepbuild acceptance 482 strands: the generated head' };
  return {
    glb: w.bytes(), vertices: face.positions.length + scalp.positions.length,
    scalp: { positions: scalp.positions, joints: scalp.positions.map(() => [0, 1, 0, 0]), weights: scalpWeights }, bindings, cards: spec.cards ?? 0,
  };
}

export function cardGlb(): Buffer {
  const w = new GlbWriter();
  const n = 8; const half = 1.2;
  const positions: Vec3[] = []; const uvs: number[][] = []; const triangles: number[][] = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { positions.push(f32([-half + (2 * half * i) / n, -half + (2 * half * j) / n, 0])); uvs.push([i / n, 1 - j / n]); }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const p = j * (n + 1) + i;
    triangles.push([p, p + 1, p + n + 2], [p, p + n + 2, p + n + 1]);
  }
  w.json.nodes = [{ name: 'card', mesh: 0 }];
  w.json.scenes = [{ nodes: [0] }];
  w.json.meshes = [{
    name: 'card',
    primitives: [{
      attributes: {
        POSITION: positionAccessor(w, positions), NORMAL: w.accessor(positions.map(() => [0, 0, 1]), 'VEC3'),
        TANGENT: w.accessor(positions.map(() => [1, 0, 0, 1]), 'VEC4'), TEXCOORD_0: w.accessor(uvs, 'VEC2'),
      },
      indices: w.accessor(triangles.flat().map((i) => [i]), 'SCALAR', 5125), mode: 4,
    }],
  }];
  w.json.asset = { version: '2.0', generator: 'deepbuild acceptance 482 strands: a hair card' };
  return w.bytes();
}

const glbs = new WeakMap<Head, Glb>();
export function scalpAt(h: Head, t: number): Vec3[] {
  let g = glbs.get(h);
  if (!g) { g = readGlb(h.glb); glbs.set(h, g); }
  const worlds = worldMatrices(g, animationNamed(g, CLIP) ?? [], t);
  const inverse = readAccessor(g, g.json.skins[0].inverseBindMatrices);
  const palette = [0, 1].map((j) => multiply(worlds.get(j)!, inverse[j]!));
  return h.scalp.positions.map((p, v) => {
    const m = new Array<number>(16).fill(0);
    h.scalp.joints[v]!.forEach((j, k) => { const wt = h.scalp.weights[v]![k]!; if (wt !== 0) palette[j]!.forEach((x, e) => { m[e]! += wt * x; }); });
    return [0, 1, 2].map((r) => m[r]! * p[0] + m[4 + r]! * p[1] + m[8 + r]! * p[2] + m[12 + r]!) as Vec3;
  });
}

export function boundPoint(b: Binding, scalp: Vec3[]): Vec3 {
  const [a, c, d] = b.triangle.map((i) => scalp[i]!) as [Vec3, Vec3, Vec3];
  return add(add(scale(a, b.bary[0]), scale(c, b.bary[1])), scale(d, b.bary[2]));
}
