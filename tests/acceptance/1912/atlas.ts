import { linear, texel, toCode, type Image } from './canvas.ts';

export interface ChestMesh { positions: number[][]; faces: number[][] }
export interface Unwrapped { positions: number[][]; faces: number[][]; uv1: number[][]; source: number[] }

const SIDES = [[0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6]];
function addBox(m: ChestMesh, min: number[], max: number[]): void {
  const base = m.positions.length;
  for (let i = 0; i < 8; i++) m.positions.push([i & 1 ? max[0]! : min[0]!, i & 2 ? max[1]! : min[1]!, i & 4 ? max[2]! : min[2]!]);
  for (const [a, b, c, d] of SIDES) m.faces.push([base + a!, base + b!, base + c!], [base + a!, base + c!, base + d!]);
}
export function chest(): ChestMesh {
  const m: ChestMesh = { positions: [], faces: [] };
  addBox(m, [0, 0, 0], [1, 0.6, 0.5]);
  addBox(m, [-0.05, 0.55, -0.05], [1.05, 0.75, 0.55]);
  return m;
}

export function chartTexels(m: Unwrapped, size: number): Int32Array {
  const owner = new Int32Array(size * size).fill(-1);
  m.faces.forEach((face, f) => {
    const [a, b, c] = face.map((v) => m.uv1[v]!) as [number[], number[], number[]];
    const den = (b[1]! - c[1]!) * (a[0]! - c[0]!) + (c[0]! - b[0]!) * (a[1]! - c[1]!);
    if (Math.abs(den) < 1e-18) return;
    const us = [a[0]!, b[0]!, c[0]!];
    const vs = [a[1]!, b[1]!, c[1]!];
    const i0 = Math.max(0, Math.floor(Math.min(...us) * size - 1)); const i1 = Math.min(size - 1, Math.ceil(Math.max(...us) * size + 1));
    const j0 = Math.max(0, Math.floor(Math.min(...vs) * size - 1)); const j1 = Math.min(size - 1, Math.ceil(Math.max(...vs) * size + 1));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      if (owner[j * size + i] !== -1) continue;
      const u = (i + 0.5) / size; const v = (j + 0.5) / size;
      const l0 = ((b[1]! - c[1]!) * (u - c[0]!) + (c[0]! - b[0]!) * (v - c[1]!)) / den;
      const l1 = ((c[1]! - a[1]!) * (u - c[0]!) + (a[0]! - c[0]!) * (v - c[1]!)) / den;
      const l2 = 1 - l0 - l1;
      if (l0 >= -1e-9 && l1 >= -1e-9 && l2 >= -1e-9) owner[j * size + i] = f;
    }
  });
  return owner;
}

export interface PaddingReport { chart: number; padded: number; background: number; wrong: string[] }
export function paddingAgainstNearest(map: Image, owner: Int32Array, padding: number): PaddingReport {
  const size = map.width;
  const report: PaddingReport = { chart: 0, padded: 0, background: 0, wrong: [] };
  const r = Math.floor(padding);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    if (owner[j * size + i]! >= 0) { report.chart++; continue; }
    let best = -1; let bestD = Infinity;
    for (let y = Math.max(0, j - r); y <= Math.min(size - 1, j + r); y++) for (let x = Math.max(0, i - r); x <= Math.min(size - 1, i + r); x++) {
      if (owner[y * size + x]! < 0) continue;
      const d = (x - i) ** 2 + (y - j) ** 2;
      if (d <= padding * padding && d < bestD) { bestD = d; best = y * size + x; }
    }
    const want = best >= 0 ? texel(map, best % size, Math.floor(best / size)) : [0, 0, 0, 0];
    if (best >= 0) report.padded++; else report.background++;
    const got = texel(map, i, j);
    if (got.some((g, k) => g !== want[k]) && report.wrong.length < 20) report.wrong.push(`texel (${i}, ${j}) is ${got.join(', ')}, ${best >= 0 ? `its nearest chart texel (${best % size}, ${Math.floor(best / size)}) is` : 'outside the padding it should be'} ${want.join(', ')}`);
  }
  return report;
}

export interface Level { size: number; rgba: Float64Array }
export function mips(map: Image, levels: number): Level[] {
  const top = new Float64Array(map.width * map.height * 4);
  for (let k = 0; k < map.width * map.height; k++) {
    for (let c = 0; c < 3; c++) top[k * 4 + c] = linear(map.rgba[k * 4 + c]!);
    top[k * 4 + 3] = map.rgba[k * 4 + 3]! / 255;
  }
  const out: Level[] = [{ size: map.width, rgba: top }];
  for (let l = 1; l < levels; l++) {
    const up = out[l - 1]!; const s = up.size >> 1; const rgba = new Float64Array(s * s * 4);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) for (let c = 0; c < 4; c++) {
      const at = (xx: number, yy: number) => up.rgba[(yy * up.size + xx) * 4 + c]!;
      rgba[(y * s + x) * 4 + c] = (at(2 * x, 2 * y) + at(2 * x + 1, 2 * y) + at(2 * x, 2 * y + 1) + at(2 * x + 1, 2 * y + 1)) / 4;
    }
    out.push({ size: s, rgba });
  }
  return out;
}
export function bilinear(level: Level, u: number, v: number): number[] {
  const s = level.size;
  const x = u * s - 0.5; const y = v * s - 0.5;
  const x0 = Math.floor(x); const y0 = Math.floor(y); const fx = x - x0; const fy = y - y0;
  const at = (xx: number, yy: number, c: number) => level.rgba[(Math.min(s - 1, Math.max(0, yy)) * s + Math.min(s - 1, Math.max(0, xx))) * 4 + c]!;
  return [0, 1, 2, 3].map((c) => (at(x0, y0, c) * (1 - fx) + at(x0 + 1, y0, c) * fx) * (1 - fy) + (at(x0, y0 + 1, c) * (1 - fx) + at(x0 + 1, y0 + 1, c) * fx) * fy);
}
const codes = (rgba: number[]): number[] => [toCode(rgba[0]!), toCode(rgba[1]!), toCode(rgba[2]!), Math.round(Math.min(1, Math.max(0, rgba[3]!)) * 255)];
const apart = (a: number[], b: number[]): number => Math.max(...codes(a).map((x, k) => Math.abs(x - codes(b)[k]!)));

function find(parent: number[], x: number): number {
  while (parent[x] !== x) { parent[x] = parent[parent[x]!]!; x = parent[x]!; }
  return x;
}
export function chartsOf(m: Unwrapped): number[] {
  const parent = m.faces.map((_, f) => f);
  const byVertex = new Map<number, number>();
  m.faces.forEach((face, f) => face.forEach((v) => { const g = byVertex.get(v); if (g === undefined) byVertex.set(v, f); else parent[find(parent, f)] = find(parent, g); }));
  const roots = new Map<number, number>();
  return m.faces.map((_, f) => { const r = find(parent, f); if (!roots.has(r)) roots.set(r, roots.size); return roots.get(r)!; });
}
export interface EdgeSide { face: number; chart: number; a: number; b: number }
export interface Edge { from: number; to: number; sides: EdgeSide[]; seam: boolean }
export function edgesOf(m: Unwrapped): Edge[] {
  const chart = chartsOf(m);
  const by = new Map<string, Edge>();
  m.faces.forEach((face, f) => {
    for (let k = 0; k < 3; k++) {
      const p = face[k]!; const q = face[(k + 1) % 3]!;
      const [a, b] = m.source[p]! < m.source[q]! ? [p, q] : [q, p];
      const key = `${m.source[a]}-${m.source[b]}`;
      const e = by.get(key) ?? by.set(key, { from: m.source[a]!, to: m.source[b]!, sides: [], seam: false }).get(key)!;
      e.sides.push({ face: f, chart: chart[f]!, a, b });
    }
  });
  const edges = [...by.values()].filter((e) => e.sides.length === 2);
  for (const e of edges) e.seam = e.sides[0]!.a !== e.sides[1]!.a || e.sides[0]!.b !== e.sides[1]!.b;
  return edges;
}
export function seededTs(seed: number, n: number): number[] {
  let s = seed >>> 0;
  return Array.from({ length: n }, () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return 0.15 + 0.7 * (s / 2 ** 32); });
}
const lerp = (a: number[], b: number[], t: number): number[] => [a[0]! + (b[0]! - a[0]!) * t, a[1]! + (b[1]! - a[1]!) * t];

export interface SeamFinding { edge: string; charts: [number, number]; mip: number; t: number; seam: number; bound: number }
export function seamsAgainstInterior(m: Unwrapped, levels: Level[], ts: number[]): { seams: number; inner: number; findings: SeamFinding[]; worst: SeamFinding[] } {
  const edges = edgesOf(m);
  const inner = edges.filter((e) => !e.seam);
  const seams = edges.filter((e) => e.seam);
  const findings: SeamFinding[] = [];
  const worst: SeamFinding[] = [];
  levels.forEach((level, mip) => {
    const half = 0.5 / level.size;
    const bound = new Map<number, number>();
    for (const e of inner) {
      const s = e.sides[0]!;
      const pa = m.uv1[s.a]!; const pb = m.uv1[s.b]!;
      const len = Math.hypot(pb[0]! - pa[0]!, pb[1]! - pa[1]!);
      if (len === 0) continue;
      const n = [-(pb[1]! - pa[1]!) / len, (pb[0]! - pa[0]!) / len];
      for (const t of ts) {
        const p = lerp(pa, pb, t);
        const change = apart(bilinear(level, p[0]! + n[0]! * half, p[1]! + n[1]! * half), bilinear(level, p[0]! - n[0]! * half, p[1]! - n[1]! * half));
        bound.set(s.chart, Math.max(bound.get(s.chart) ?? 0, change));
      }
    }
    for (const e of seams) {
      const [x, y] = e.sides as [EdgeSide, EdgeSide];
      const limit = Math.max(bound.get(x.chart) ?? 0, bound.get(y.chart) ?? 0);
      let top: SeamFinding | undefined;
      for (const t of ts) {
        const seam = apart(bilinear(level, ...(lerp(m.uv1[x.a]!, m.uv1[x.b]!, t) as [number, number])), bilinear(level, ...(lerp(m.uv1[y.a]!, m.uv1[y.b]!, t) as [number, number])));
        const f: SeamFinding = { edge: `${e.from}–${e.to}`, charts: [x.chart, y.chart], mip, t, seam, bound: limit };
        if (seam > limit) findings.push(f);
        if (!top || seam > top.seam) top = f;
      }
      if (top) worst.push(top);
    }
  });
  return { seams: seams.length, inner: inner.length, findings, worst };
}
