import type { Mesh, OutMesh, Vec } from './meshes.ts';

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export const itemsOf = (m: Mesh) => m.items ?? [{ id: 'mesh', matrix: IDENTITY }];
const apply = (m: number[], p: Vec): Vec => [0, 1, 2].map((r) => m[r]! * p[0]! + m[4 + r]! * p[1]! + m[8 + r]! * p[2]! + m[12 + r]!);
const sub = (a: Vec, b: Vec): Vec => a.map((x, i) => x - b[i]!);
function area3(a: Vec, b: Vec, c: Vec): number {
  const u = sub(b, a);
  const v = sub(c, a);
  return Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2;
}
const signed2 = (a: Vec, b: Vec, c: Vec): number => ((b[0]! - a[0]!) * (c[1]! - a[1]!) - (c[0]! - a[0]!) * (b[1]! - a[1]!)) / 2;

export function worldAreas(input: Mesh): number[] {
  return itemsOf(input).flatMap((it) => input.faces.map(([a, b, c]) => area3(apply(it.matrix, input.positions[a!]!), apply(it.matrix, input.positions[b!]!), apply(it.matrix, input.positions[c!]!))));
}
export function zeroAreaFaces(input: Mesh): number[] {
  const areas = worldAreas(input);
  const total = areas.reduce((s, x) => s + x, 0);
  const F = input.faces.length;
  return input.faces.map((_, k) => k).filter((k) => areas.some((a, f) => f % F === k && a <= 1e-12 * total));
}

function find(parent: number[], x: number): number {
  while (parent[x] !== x) { parent[x] = parent[parent[x]!]!; x = parent[x]!; }
  return x;
}
function groups(n: number, keep: (f: number) => boolean, joins: (union: (a: number, b: number) => void) => void): number[][] {
  const parent = Array.from({ length: n }, (_, i) => i);
  joins((a, b) => { parent[find(parent, a)] = find(parent, b); });
  const by = new Map<number, number[]>();
  for (let f = 0; f < n; f++) if (keep(f)) { const r = find(parent, f); (by.get(r) ?? by.set(r, []).get(r)!).push(f); }
  return [...by.values()].sort((a, b) => a[0]! - b[0]!);
}

export function planarCharts(input: Mesh): number[][] {
  const zero = new Set(zeroAreaFaces(input));
  const normal = input.faces.map(([a, b, c]) => {
    const u = sub(input.positions[b!]!, input.positions[a!]!);
    const v = sub(input.positions[c!]!, input.positions[a!]!);
    const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
    const l = Math.hypot(...n) || 1;
    return n.map((x) => x / l);
  });
  const edges = new Map<string, number[]>();
  input.faces.forEach((f, k) => { if (!zero.has(k)) for (let i = 0; i < 3; i++) { const key = [f[i]!, f[(i + 1) % 3]!].sort((x, y) => x - y).join(','); (edges.get(key) ?? edges.set(key, []).get(key)!).push(k); } });
  return groups(input.faces.length, (k) => !zero.has(k), (union) => {
    for (const fs of edges.values()) for (const a of fs) for (const b of fs) if (a < b && normal[a]!.reduce((s, x, i) => s + x * normal[b]![i]!, 0) > 1 - 1e-9) union(a, b);
  });
}

export interface Chart { chart: number; item: number; faces: number[]; inputFaces: number[]; density: number; stretch99: number; box: [number, number, number, number] }
export interface Measured { charts: Chart[]; excluded: number[]; overlaps: [number, number][]; flips: { chart: number; face: number }[]; gaps: { a: number; b: number; px: number }[]; extentPx: number; problems: string[] }

function clip(poly: Vec[], a: Vec, b: Vec): Vec[] {
  const side = (p: Vec) => (b[0]! - a[0]!) * (p[1]! - a[1]!) - (b[1]! - a[1]!) * (p[0]! - a[0]!);
  const out: Vec[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    const sp = side(p);
    const sq = side(q);
    if (sp >= 0) out.push(p);
    if ((sp >= 0) !== (sq >= 0)) { const t = sp / (sp - sq); out.push([p[0]! + t * (q[0]! - p[0]!), p[1]! + t * (q[1]! - p[1]!)]); }
  }
  return out;
}
function shared(t: Vec[], u: Vec[]): number {
  const ccw = (x: Vec[]) => (signed2(x[0]!, x[1]!, x[2]!) < 0 ? [x[0]!, x[2]!, x[1]!] : x);
  const s = ccw(t);
  let poly = ccw(u);
  for (let i = 0; i < 3 && poly.length; i++) poly = clip(poly, s[i]!, s[(i + 1) % 3]!);
  let area = 0;
  for (let i = 0; i < poly.length; i++) area += poly[i]![0]! * poly[(i + 1) % poly.length]![1]! - poly[(i + 1) % poly.length]![0]! * poly[i]![1]!;
  return Math.abs(area) / 2;
}

export function measure(input: Mesh, out: OutMesh, resolution: number): Measured {
  const F = input.faces.length;
  const zero = new Set(zeroAreaFaces(input));
  const world = worldAreas(input);
  const n = out.faces.length;
  const isZero = (f: number) => zero.has(f % F);
  const uv = (v: number): Vec => (out.uv1[v] ?? [NaN, NaN]).map((x) => x * resolution);
  const tri = (f: number) => out.faces[f]!.map(uv);
  const users = new Map<number, number[]>();
  out.faces.forEach((f, k) => { if (!isZero(k)) for (const v of f) (users.get(v) ?? users.set(v, []).get(v)!).push(k); });
  const sets = groups(n, (k) => !isZero(k), (union) => { for (const fs of users.values()) for (const f of fs) union(fs[0]!, f); });
  const problems: string[] = [];
  const charts: Chart[] = sets.map((faces, chart) => {
    const uvA = faces.map((f) => { const [a, b, c] = tri(f); return Math.abs(signed2(a!, b!, c!)); });
    const wA = faces.map((f) => world[f]!);
    const su = uvA.reduce((s, x) => s + x, 0);
    const sw = wA.reduce((s, x) => s + x, 0);
    const stretches = faces.map((_, i) => { const s = uvA[i]! / wA[i]! / (su / sw); return { s: Math.max(s, 1 / s) - 1, w: wA[i]! }; }).sort((x, y) => x.s - y.s);
    let cum = 0;
    const p99 = stretches.find((x) => (cum += x.w) >= 0.99 * sw)?.s ?? stretches.at(-1)!.s;
    const pts = faces.flatMap(tri);
    const items = new Set(faces.map((f) => Math.floor(f / F)));
    if (items.size > 1) problems.push(`chart ${chart} spans items ${[...items].join(', ')}`);
    return { chart, item: Math.floor(faces[0]! / F), faces, inputFaces: faces.map((f) => f % F), density: Math.sqrt(su / sw), stretch99: p99, box: [Math.min(...pts.map((p) => p[0]!)), Math.min(...pts.map((p) => p[1]!)), Math.max(...pts.map((p) => p[0]!)), Math.max(...pts.map((p) => p[1]!))] };
  });
  const flips = charts.flatMap((c) => {
    const signs = c.faces.map((f) => { const [a, b, d] = tri(f); return signed2(a!, b!, d!); });
    const total = signs.reduce((s, x) => s + x, 0);
    return c.faces.filter((_, i) => signs[i]! * total < 0).map((f) => ({ chart: c.chart, face: f % F }));
  });
  const overlaps: [number, number][] = [];
  const gaps: { a: number; b: number; px: number }[] = [];
  for (const a of charts) for (const b of charts) {
    if (a.chart >= b.chart) continue;
    const dx = Math.max(0, b.box[0] - a.box[2], a.box[0] - b.box[2]);
    const dy = Math.max(0, b.box[1] - a.box[3], a.box[1] - b.box[3]);
    const hit = dx === 0 && dy === 0 && a.faces.some((f) => b.faces.some((g) => shared(tri(f), tri(g)) > 1e-6));
    if (hit) overlaps.push([a.chart, b.chart]);
    else gaps.push({ a: a.chart, b: b.chart, px: Math.hypot(dx, dy) });
  }
  const used = out.faces.filter((_, k) => !isZero(k)).flat().map(uv);
  const lowest = Math.min(...used.flat());
  if (lowest < 0) problems.push(`uv1 reaches ${lowest} px, below 0`);
  return { charts, excluded: [...zero].sort((a, b) => a - b), overlaps, flips, gaps, extentPx: Math.max(...used.flat()), problems };
}

export const smallestFit = (m: Measured): number => Math.ceil(m.extentPx - 1e-6);

export function faultsAgainst(m: Measured, want: { density: number; padding: number }): string[] {
  return [
    ...m.problems,
    ...m.overlaps.map(([a, b]) => `charts ${a} and ${b} overlap`),
    ...m.flips.map((x) => `chart ${x.chart} face ${x.face} is flipped`),
    ...m.charts.filter((c) => c.stretch99 > 0.25).map((c) => `chart ${c.chart} stretches ${c.stretch99}`),
    ...m.charts.filter((c) => Math.abs(c.density - want.density) > 0.1 * want.density).map((c) => `chart ${c.chart} density ${c.density}`),
    ...m.gaps.filter((g) => g.px < want.padding - 1e-6).map((g) => `charts ${g.a} and ${g.b} lie ${g.px} px apart`),
  ];
}

export function faceOrderFaults(input: Mesh, out: OutMesh): string[] {
  const F = input.faces.length;
  const items = itemsOf(input).length;
  if (out.faces.length !== F * items) return [`the output has ${out.faces.length} faces where the input has ${F} faces × ${items} items`];
  return out.faces.flatMap((f, k) => (f.every((v, c) => out.source[v] === input.faces[k % F]![c]) ? [] : [`output face ${k} isn't input face ${k % F}: sources ${JSON.stringify(f.map((v) => out.source[v]))}, input ${JSON.stringify(input.faces[k % F])}`]));
}

const bits = (xs: Vec | undefined): string => (xs ? [...new BigUint64Array(Float64Array.from(xs).buffer)].map((b) => b.toString(16)).join(',') : 'none');
export const ATTRIBUTES = ['positions', 'normals', 'uv0', 'joints', 'weights'] as const;
export function attributeFaults(input: Mesh, out: OutMesh): string[] {
  const faults: string[] = [];
  for (const name of ATTRIBUTES) {
    const from = input[name];
    if (!from) continue;
    const to = out[name];
    if (!to || to.length !== out.uv1.length) { faults.push(`the output carries ${to?.length ?? 'no'} ${name} for ${out.uv1.length} vertices`); continue; }
    to.forEach((x, v) => { if (bits(x) !== bits(from[out.source[v]!])) faults.push(`vertex ${v} (split from ${out.source[v]}) carries ${name} ${JSON.stringify(x)}, not ${JSON.stringify(from[out.source[v]!])}`); });
  }
  return faults;
}
