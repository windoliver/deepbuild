export type Vec = [number, number, number];

export const RADIUS = 0.5;
export const BUMP = 0.005;
export const LOBE_POWER = 10;
export const LOW = { segments: 32, rings: 15, charts: 4 } as const;
export const HIGH = { segments: 100, rings: 100 } as const;

export const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec, s: number): Vec => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a: Vec): number => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: Vec): Vec => scale(a, 1 / length(a));
export const degreesBetween = (a: Vec, b: Vec): number => (Math.acos(Math.max(-1, Math.min(1, dot(unit(a), unit(b))))) * 180) / Math.PI;

function rotation(yaw: number, pitch: number): (v: Vec) => Vec {
  const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
  return (v) => {
    const x1 = cp * v[0] + sp * v[2]; const z1 = -sp * v[0] + cp * v[2];
    return [cy * x1 - sy * v[1], sy * x1 + cy * v[1], z1];
  };
}
const turn = rotation(0.4, 1.424);
const GOLDEN = (1 + Math.sqrt(5)) / 2;
const ICOSAHEDRON: Vec[] = [
  [0, 1, GOLDEN], [0, -1, GOLDEN], [0, 1, -GOLDEN], [0, -1, -GOLDEN], [1, GOLDEN, 0], [-1, GOLDEN, 0],
  [1, -GOLDEN, 0], [-1, -GOLDEN, 0], [GOLDEN, 0, 1], [-GOLDEN, 0, 1], [GOLDEN, 0, -1], [-GOLDEN, 0, -1],
].map((v) => turn(unit(v as Vec)));
const AXES = [0, 1, 4, 5, 8, 9].map((i) => ICOSAHEDRON[i]!);

export function crests(): Vec[] { return ICOSAHEDRON.map((v) => [...v] as Vec); }
export function troughs(): Vec[] {
  const out: Vec[] = [];
  const edge = Math.min(...ICOSAHEDRON.slice(1).map((v) => degreesBetween(ICOSAHEDRON[0]!, v))) + 1e-6;
  for (let a = 0; a < 12; a++) for (let b = a + 1; b < 12; b++) for (let c = b + 1; c < 12; c++) {
    const [p, q, r] = [ICOSAHEDRON[a]!, ICOSAHEDRON[b]!, ICOSAHEDRON[c]!];
    if (degreesBetween(p, q) < edge && degreesBetween(q, r) < edge && degreesBetween(p, r) < edge) out.push(unit(add(add(p, q), r)));
  }
  return out;
}
const lobes = (d: Vec): number => AXES.reduce((s, a) => s + dot(d, a) ** LOBE_POWER, 0);
const TOP = lobes(ICOSAHEDRON[0]!);
const BOTTOM = lobes(troughs()[0]!);
const MID = (TOP + BOTTOM) / 2;
const HALF = (TOP - BOTTOM) / 2;

export const bump = (d: Vec): number => (BUMP * (lobes(unit(d)) - MID)) / HALF;
export const surfaceRadius = (d: Vec): number => RADIUS + bump(d);
function bumpGradient(d: Vec): Vec {
  let g: Vec = [0, 0, 0];
  for (const a of AXES) g = add(g, scale(a, LOBE_POWER * dot(d, a) ** (LOBE_POWER - 1)));
  return scale(g, BUMP / HALF);
}
export function analyticNormal(x: Vec): Vec {
  const r = length(x); const d = scale(x, 1 / r);
  const g = bumpGradient(d);
  const tangential = sub(g, scale(d, dot(g, d)));
  return unit(sub(d, scale(tangential, 1 / r)));
}
export function analyticHit(from: Vec, along: Vec, distance: number): Vec | undefined {
  const outside = (t: number): number => { const x = sub(from, scale(along, t)); return length(x) - surfaceRadius(x); };
  if (outside(0) <= 0 || outside(distance) > 0) return undefined;
  let lo = 0; let hi = distance;
  for (let k = 0; k < 80; k++) { const mid = (lo + hi) / 2; if (outside(mid) > 0) lo = mid; else hi = mid; }
  return sub(from, scale(along, (lo + hi) / 2));
}

const onSphere = (theta: number, phi: number): Vec => [Math.sin(theta) * Math.cos(phi), Math.sin(theta) * Math.sin(phi), Math.cos(theta)];

export interface LowMesh { positions: Vec[]; faces: [number, number, number][]; uv1: [number, number][]; normals: Vec[] }
export function lowSphere(): LowMesh {
  const { segments, rings, charts } = LOW;
  const per = segments / charts;
  const m: LowMesh = { positions: [], faces: [], uv1: [], normals: [] };
  const vertex = (theta: number, phi: number, u: number, v: number): number => {
    const d = onSphere(theta, phi);
    m.positions.push(scale(d, RADIUS)); m.normals.push(d); m.uv1.push([u, v]);
    return m.positions.length - 1;
  };
  const uOf = (c: number, column: number): number => 0.015 + 0.25 * c + (column / per) * 0.22;
  const vOf = (ring: number): number => 0.02 + (ring / (rings + 1)) * 0.96;
  const step = Math.PI / (rings + 1);
  const ring: number[][][] = []; const north: number[][] = []; const south: number[][] = [];
  for (let c = 0; c < charts; c++) {
    ring.push([]);
    for (let k = 1; k <= rings; k++) {
      const row: number[] = [];
      for (let col = 0; col <= per; col++) row.push(vertex(k * step, ((c * per + col) * 2 * Math.PI) / segments, uOf(c, col), vOf(k)));
      ring[c]!.push(row);
    }
    north.push([]); south.push([]);
    for (let col = 0; col < per; col++) {
      north[c]!.push(vertex(0, 0, uOf(c, col + 0.5), vOf(0)));
      south[c]!.push(vertex(Math.PI, 0, uOf(c, col + 0.5), vOf(rings + 1)));
    }
  }
  const at = (s: number): [number, number] => [Math.floor(s / per), s % per];
  for (let s = 0; s < segments; s++) { const [c, col] = at(s); m.faces.push([north[c]![col]!, ring[c]![0]![col]!, ring[c]![0]![col + 1]!]); }
  for (let k = 0; k < rings - 1; k++) for (let s = 0; s < segments; s++) {
    const [c, col] = at(s); const up = ring[c]![k]!; const down = ring[c]![k + 1]!;
    m.faces.push([up[col]!, down[col]!, down[col + 1]!], [up[col]!, down[col + 1]!, up[col + 1]!]);
  }
  for (let s = 0; s < segments; s++) { const [c, col] = at(s); m.faces.push([south[c]![col]!, ring[c]![rings - 1]![col + 1]!, ring[c]![rings - 1]![col]!]); }
  return m;
}

export interface HighMesh { positions: Vec[]; normals: Vec[]; indices: number[] }
const f32 = (v: Vec): Vec => [Math.fround(v[0]), Math.fround(v[1]), Math.fround(v[2])];
export function highSphere(): HighMesh {
  const { segments, rings } = HIGH;
  const m: HighMesh = { positions: [], normals: [], indices: [] };
  const put = (d: Vec): void => { const x = scale(d, surfaceRadius(d)); m.positions.push(f32(x)); m.normals.push(f32(analyticNormal(x))); };
  put([0, 0, 1]);
  for (let k = 1; k <= rings; k++) for (let s = 0; s < segments; s++) put(onSphere((k * Math.PI) / (rings + 1), (s * 2 * Math.PI) / segments));
  put([0, 0, -1]);
  const v = (k: number, s: number): number => 1 + (k - 1) * segments + (s % segments);
  const last = m.positions.length - 1;
  for (let s = 0; s < segments; s++) m.indices.push(0, v(1, s), v(1, s + 1));
  for (let k = 1; k < rings; k++) for (let s = 0; s < segments; s++) m.indices.push(v(k, s), v(k + 1, s), v(k + 1, s + 1), v(k, s), v(k + 1, s + 1), v(k, s + 1));
  for (let s = 0; s < segments; s++) m.indices.push(last, v(rings, s + 1), v(rings, s));
  return m;
}

export function glb(m: HighMesh): Buffer {
  const count = m.positions.length;
  const pos = Buffer.alloc(count * 12); const nor = Buffer.alloc(count * 12); const idx = Buffer.alloc(m.indices.length * 4);
  m.positions.forEach((p, i) => p.forEach((x, k) => pos.writeFloatLE(x, i * 12 + k * 4)));
  m.normals.forEach((p, i) => p.forEach((x, k) => nor.writeFloatLE(x, i * 12 + k * 4)));
  m.indices.forEach((x, i) => idx.writeUInt32LE(x, i * 4));
  const bin = Buffer.concat([pos, nor, idx]);
  const min = [0, 1, 2].map((k) => Math.min(...m.positions.map((p) => p[k]!)));
  const max = [0, 1, 2].map((k) => Math.max(...m.positions.map((p) => p[k]!)));
  const json = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, mode: 4 }] }],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: pos.length, target: 34962 },
      { buffer: 0, byteOffset: pos.length, byteLength: nor.length, target: 34962 },
      { buffer: 0, byteOffset: pos.length + nor.length, byteLength: idx.length, target: 34963 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count, type: 'VEC3', min, max },
      { bufferView: 1, componentType: 5126, count, type: 'VEC3' },
      { bufferView: 2, componentType: 5125, count: m.indices.length, type: 'SCALAR' },
    ],
  };
  let text = Buffer.from(JSON.stringify(json));
  if (text.length % 4) text = Buffer.concat([text, Buffer.alloc(4 - (text.length % 4), 0x20)]);
  const head = Buffer.alloc(12); head.write('glTF', 0, 'latin1'); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + text.length + 8 + bin.length, 8);
  const chunk = (type: number, body: Buffer): Buffer => { const h = Buffer.alloc(8); h.writeUInt32LE(body.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, body]); };
  return Buffer.concat([head, chunk(0x4e4f534a, text), chunk(0x004e4942, bin)]);
}

function rayTriangle(origin: Vec, dir: Vec, a: Vec, b: Vec, c: Vec): { t: number; l1: number; l2: number } | undefined {
  const e1 = sub(b, a); const e2 = sub(c, a); const p = cross(dir, e2); const det = dot(e1, p);
  if (Math.abs(det) < 1e-20) return undefined;
  const s = sub(origin, a); const l1 = dot(s, p) / det; const q = cross(s, e1); const l2 = dot(dir, q) / det;
  if (l1 < -1e-12 || l2 < -1e-12 || l1 + l2 > 1 + 1e-12) return undefined;
  return { t: dot(e2, q) / det, l1, l2 };
}
export interface RadialHit { radius: number; face: number; l1: number; l2: number }
export function radialHit(m: HighMesh, d: Vec): RadialHit {
  const { segments, rings } = HIGH;
  const theta = Math.acos(Math.max(-1, Math.min(1, d[2] / length(d))));
  const phi = (Math.atan2(d[1], d[0]) + 2 * Math.PI) % (2 * Math.PI);
  const row = Math.floor(theta / (Math.PI / (rings + 1))); const seg = Math.floor(phi / ((2 * Math.PI) / segments));
  const faces: number[] = [];
  for (let r = row - 1; r <= row + 1; r++) for (let s = seg - 1; s <= seg + 1; s++) {
    if (r < 0 || r > rings) continue;
    const ss = (s + segments) % segments;
    if (r === 0) faces.push(ss);
    else if (r === rings) faces.push(segments + 2 * segments * (rings - 1) + ss);
    else faces.push(segments + 2 * segments * (r - 1) + 2 * ss, segments + 2 * segments * (r - 1) + 2 * ss + 1);
  }
  for (const f of faces) {
    const [a, b, c] = [0, 1, 2].map((k) => m.positions[m.indices[f * 3 + k]!]!) as [Vec, Vec, Vec];
    const hit = rayTriangle([0, 0, 0], d, a, b, c);
    if (hit && hit.t > 0) return { radius: hit.t * length(d), face: f, l1: hit.l1, l2: hit.l2 };
  }
  throw Error(`no high triangle lies along (${d.join(', ')})`);
}

export interface Covered { size: number; face: Int32Array; bary: Float64Array; count: number }
export function coveredTexels(m: LowMesh, size: number): Covered {
  const face = new Int32Array(size * size).fill(-1);
  const bary = new Float64Array(size * size * 3);
  let count = 0;
  m.faces.forEach((tri, f) => {
    const [a, b, c] = tri.map((v) => m.uv1[v]!) as [[number, number], [number, number], [number, number]];
    const den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
    if (Math.abs(den) < 1e-18) return;
    const i0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]) * size - 1)); const i1 = Math.min(size - 1, Math.ceil(Math.max(a[0], b[0], c[0]) * size + 1));
    const j0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]) * size - 1)); const j1 = Math.min(size - 1, Math.ceil(Math.max(a[1], b[1], c[1]) * size + 1));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * size + i;
      if (face[k] !== -1) continue;
      const u = (i + 0.5) / size; const v = (j + 0.5) / size;
      const l0 = ((b[1] - c[1]) * (u - c[0]) + (c[0] - b[0]) * (v - c[1])) / den;
      const l1 = ((c[1] - a[1]) * (u - c[0]) + (a[0] - c[0]) * (v - c[1])) / den;
      const l2 = 1 - l0 - l1;
      if (l0 >= -1e-9 && l1 >= -1e-9 && l2 >= -1e-9) { face[k] = f; bary.set([l0, l1, l2], k * 3); count++; }
    }
  });
  return { size, face, bary, count };
}

export interface Frame { position: Vec; t: Vec; b: Vec; n: Vec }
export function frameAt(m: LowMesh, cov: Covered, k: number): Frame {
  const f = cov.face[k]!; const tri = m.faces[f]!;
  const [l0, l1, l2] = [cov.bary[k * 3]!, cov.bary[k * 3 + 1]!, cov.bary[k * 3 + 2]!];
  const [p0, p1, p2] = tri.map((v) => m.positions[v]!) as [Vec, Vec, Vec];
  const [w0, w1, w2] = tri.map((v) => m.uv1[v]!) as [[number, number], [number, number], [number, number]];
  const position = add(add(scale(p0, l0), scale(p1, l1)), scale(p2, l2));
  const n = unit(add(add(scale(m.normals[tri[0]]!, l0), scale(m.normals[tri[1]]!, l1)), scale(m.normals[tri[2]]!, l2)));
  const dp1 = sub(p1, p0); const dp2 = sub(p2, p0);
  const [du1, dv1, du2, dv2] = [w1[0] - w0[0], w1[1] - w0[1], w2[0] - w0[0], w2[1] - w0[1]];
  const det = du1 * dv2 - du2 * dv1;
  const dpdu = scale(sub(scale(dp1, dv2), scale(dp2, dv1)), 1 / det);
  const dpdv = scale(sub(scale(dp2, du1), scale(dp1, du2)), 1 / det);
  const t = unit(sub(dpdu, scale(n, dot(dpdu, n))));
  let b = cross(n, t);
  if (dot(b, dpdv) > 0) b = scale(b, -1);
  return { position, t, b, n };
}
export const toWorld = (f: Frame, ts: Vec): Vec => unit(add(add(scale(f.t, ts[0]), scale(f.b, ts[1])), scale(f.n, ts[2])));
export const decodeNormal = (r: number, g: number, b: number): Vec => unit([(2 * r) / 255 - 1, (2 * g) / 255 - 1, (2 * b) / 255 - 1]);

function find(parent: number[], x: number): number {
  while (parent[x] !== x) { parent[x] = parent[parent[x]!]!; x = parent[x]!; }
  return x;
}
export function chartsOf(m: LowMesh): number[] {
  const parent = m.faces.map((_, f) => f);
  const byVertex = new Map<number, number>();
  m.faces.forEach((tri, f) => tri.forEach((v) => { const g = byVertex.get(v); if (g === undefined) byVertex.set(v, f); else parent[find(parent, f)] = find(parent, g); }));
  const roots = new Map<number, number>();
  const firstFace = new Map<number, number>();
  m.faces.forEach((_, f) => { const r = find(parent, f); if (!firstFace.has(r)) firstFace.set(r, f); });
  [...firstFace.entries()].sort((a, b) => a[1] - b[1]).forEach(([r], n) => roots.set(r, n));
  return m.faces.map((_, f) => roots.get(find(parent, f))!);
}

export interface Recast { covered: number; missed: number; percent: number; charts: number[]; largestGap: number }
export function recast(low: LowMesh, high: HighMesh, cov: Covered, cage: number): Recast {
  const chart = chartsOf(low);
  const hitCharts = new Set<number>();
  let missed = 0; let largestGap = 0;
  for (let k = 0; k < cov.size * cov.size; k++) {
    if (cov.face[k]! < 0) continue;
    const f = frameAt(low, cov, k);
    const gap = radialHit(high, f.n).radius - length(f.position);
    if (gap > cage) { missed++; hitCharts.add(chart[cov.face[k]!]!); largestGap = Math.max(largestGap, gap); }
  }
  return { covered: cov.count, missed, percent: (100 * missed) / cov.count, charts: [...hitCharts].sort((a, b) => a - b), largestGap };
}

export function texelOf(m: LowMesh, d: Vec, size: number): [number, number] {
  for (const tri of m.faces) {
    const [a, b, c] = tri.map((v) => m.positions[v]!) as [Vec, Vec, Vec];
    const hit = rayTriangle([0, 0, 0], unit(d), a, b, c);
    if (!hit || hit.t <= 0) continue;
    const [w0, w1, w2] = tri.map((v) => m.uv1[v]!) as [[number, number], [number, number], [number, number]];
    const l0 = 1 - hit.l1 - hit.l2;
    const u = l0 * w0[0] + hit.l1 * w1[0] + hit.l2 * w2[0]; const v = l0 * w0[1] + hit.l1 * w1[1] + hit.l2 * w2[1];
    return [Math.min(size - 1, Math.floor(u * size)), Math.min(size - 1, Math.floor(v * size))];
  }
  throw Error(`no low face lies along (${d.join(', ')})`);
}

export function seededAround(centres: Vec[], seed: number, n: number, withinDegrees: number): Vec[] {
  let s = seed >>> 0;
  const next = (): number => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
  return Array.from({ length: n }, () => {
    const c = centres[Math.floor(next() * centres.length)]!;
    const helper: Vec = Math.abs(c[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    const e1 = unit(cross(c, helper)); const e2 = cross(c, e1);
    const angle = (withinDegrees * Math.PI / 180) * Math.sqrt(next()); const around = 2 * Math.PI * next();
    return unit(add(scale(c, Math.cos(angle)), scale(add(scale(e1, Math.cos(around)), scale(e2, Math.sin(around))), Math.sin(angle))));
  });
}

export interface NormalReading { covered: number; unhit: number; within: number; tilted: number; showsBump: number; worst: string[] }
export function normalAgainstAnalytic(rgba: Uint8Array, low: LowMesh, cov: Covered, cage: number, distance: number, withinDegrees: number): NormalReading {
  const reading: NormalReading = { covered: cov.count, unhit: 0, within: 0, tilted: 0, showsBump: 0, worst: [] };
  for (let k = 0; k < cov.size * cov.size; k++) {
    if (cov.face[k]! < 0) continue;
    if (rgba[k * 4 + 3] !== 255) { reading.unhit++; continue; }
    const f = frameAt(low, cov, k);
    const hit = analyticHit(add(f.position, scale(f.n, cage)), f.n, distance);
    if (!hit) throw Error(`the analytic surface lies outside the cage or past the distance at texel (${k % cov.size}, ${Math.floor(k / cov.size)})`);
    const want = analyticNormal(hit);
    const off = degreesBetween(toWorld(f, decodeNormal(rgba[k * 4]!, rgba[k * 4 + 1]!, rgba[k * 4 + 2]!)), want);
    const tilt = degreesBetween(f.n, want);
    if (off <= withinDegrees) reading.within++;
    else if (reading.worst.length < 20) reading.worst.push(`texel (${k % cov.size}, ${Math.floor(k / cov.size)}) is ${off.toFixed(2)}° off`);
    if (tilt >= 2) { reading.tilted++; if (off < tilt / 2) reading.showsBump++; }
  }
  return reading;
}

export interface SeedReading { point: Vec; texel: [number, number]; rgba: [number, number, number, number] }
export function readAt(rgba: Uint8Array, size: number, low: LowMesh, points: Vec[]): SeedReading[] {
  return points.map((point) => {
    const [i, j] = texelOf(low, point, size); const o = (j * size + i) * 4;
    return { point, texel: [i, j], rgba: [rgba[o]!, rgba[o + 1]!, rgba[o + 2]!, rgba[o + 3]!] };
  });
}
