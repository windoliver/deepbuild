import { transform, type Unwrapped } from './glb.ts';

export type V2 = [number, number];
export type V3 = number[];
export const sub = (a: V3, b: V3): V3 => a.map((v, i) => v - b[i]!);
export const dot = (a: V3, b: V3): number => a.reduce((s, v, i) => s + v * b[i]!, 0);
export const cross = (a: V3, b: V3): V3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
export const norm = (a: V3): number => Math.hypot(...a);
export const unit = (a: V3): V3 => a.map((v) => v / norm(a));
export const angle = (a: V3, b: V3): number => Math.atan2(norm(cross(a, b)), dot(a, b));
export const uvArea = (t: V2[]): number => ((t[1]![0] - t[0]![0]) * (t[2]![1] - t[0]![1]) - (t[1]![1] - t[0]![1]) * (t[2]![0] - t[0]![0])) / 2;

export interface FaceOf { face: number; mesh: number; prim: number; local: number; corners: number[] }
export function facesOf(u: Unwrapped): FaceOf[] {
  const first = u.items[0];
  if (!first) throw Error('the output places no mesh');
  return u.faces.filter((f) => f.itemIndex === 0).map((f, face) => ({ face, mesh: first.mesh, prim: f.prim, local: localIndex(u, f.prim, face), corners: f.corners }));
}
function localIndex(u: Unwrapped, prim: number, face: number): number {
  let before = 0;
  for (let p = 0; p < prim; p++) before += u.prims[0]![p]!.indices.length / 3;
  return face - before;
}
export function attribute(u: Unwrapped, f: FaceOf, name: string): number[][] {
  const a = u.prims[0]![f.prim]!.attributes[name];
  if (!a) throw Error(`the output's primitive ${f.prim} has no ${name}`);
  if (a.componentType !== 5126) throw Error(`the output's ${name} isn't 32-bit float (component type ${a.componentType})`);
  return f.corners.map((c) => a.numbers(c));
}

export function charts(u: Unwrapped): number[][] {
  const faces = facesOf(u);
  const parent = faces.map((_, k) => k);
  const find = (k: number): number => (parent[k] === k ? k : (parent[k] = find(parent[k]!)));
  const owner = new Map<string, number>();
  faces.forEach((f, k) => {
    for (const c of f.corners) {
      const key = `${f.prim}/${c}`;
      const o = owner.get(key);
      if (o === undefined) owner.set(key, k); else parent[find(k)] = find(o);
    }
  });
  const groups = new Map<number, number[]>();
  faces.forEach((_, k) => groups.set(find(k), [...(groups.get(find(k)) ?? []), k]));
  return [...groups.values()];
}

function separated(a: V2[], b: V2[]): boolean {
  for (const [p, q] of [[a, b], [b, a]] as const) {
    const orient = Math.sign(uvArea(p));
    for (let i = 0; i < 3; i++) {
      const s = p[i]!; const e = p[(i + 1) % 3]!;
      if (q.every((v) => orient * uvArea([s, e, v]) <= 0)) return true;
    }
  }
  return false;
}
function pointToSegment(p: V2, a: V2, b: V2): number {
  const d: V2 = [b[0] - a[0], b[1] - a[1]];
  const l = d[0] * d[0] + d[1] * d[1];
  const t = l === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / l));
  return Math.hypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1]);
}
export function triangleGap(a: V2[], b: V2[]): number {
  if (!separated(a, b)) return 0;
  let best = Infinity;
  for (const [p, q] of [[a, b], [b, a]] as const) for (const v of p) for (let i = 0; i < 3; i++) best = Math.min(best, pointToSegment(v, q[i]!, q[(i + 1) % 3]!));
  return best;
}
export function chartGapPx(u: Unwrapped, a: number[], b: number[], resolution: number): number {
  const faces = facesOf(u);
  const px = (k: number): V2[] => attribute(u, faces[k]!, 'TEXCOORD_1').map(([x, y]) => [x! * resolution, y! * resolution]);
  let best = Infinity;
  for (const i of a) for (const j of b) best = Math.min(best, triangleGap(px(i), px(j)));
  return best;
}

export interface Layout { flipped: number[]; outside: number[]; densities: number[]; charts: number[][] }
export function layout(u: Unwrapped, resolution: number): Layout {
  const faces = facesOf(u);
  const matrix = u.items[0]!.matrix;
  const uv = (k: number) => attribute(u, faces[k]!, 'TEXCOORD_1') as V2[];
  const world = (k: number) => { const [a, b, c] = attribute(u, faces[k]!, 'POSITION').map((p) => transform(matrix, p)); return norm(cross(sub(b!, a!), sub(c!, a!))) / 2; };
  const flipped = faces.map((_, k) => k).filter((k) => uvArea(uv(k)) <= 0);
  const outside = faces.map((_, k) => k).filter((k) => uv(k).some(([x, y]) => x < 0 || y < 0 || x > 1 || y > 1));
  const all = charts(u);
  const densities = all.map((c) => Math.sqrt(c.reduce((s, k) => s + Math.abs(uvArea(uv(k))) * resolution * resolution, 0) / c.reduce((s, k) => s + world(k), 0)));
  return { flipped, outside, densities, charts: all };
}

export interface Corner { mesh: number; prim: number; face: number; local: number; corner: number; vertex: number; position: V3; normal: V3; tangent: V3; w: number; uvSign: number }
export const cornerName = (c: { mesh: number; prim: number; local: number; corner: number }): string => `mesh ${c.mesh} primitive ${c.prim} face ${c.local} corner ${c.corner}`;
export function cornersOf(u: Unwrapped, uvName: 'TEXCOORD_0' | 'TEXCOORD_1'): Corner[] {
  const faces = facesOf(u);
  const areas = faces.map((f) => uvArea(attribute(u, f, uvName) as V2[]));
  const total = areas.reduce((s, a) => s + Math.abs(a), 0);
  return faces.flatMap((f, k) => {
    const [pos, nor, tan] = ['POSITION', 'NORMAL', 'TANGENT'].map((n) => attribute(u, f, n));
    const sign = Math.abs(areas[k]!) < 1e-12 * total ? 0 : Math.sign(areas[k]!);
    return f.corners.map((vertex, corner) => ({
      mesh: f.mesh, prim: f.prim, face: k, local: f.local, corner, vertex,
      position: pos![corner]!, normal: nor![corner]!, tangent: tan![corner]!.slice(0, 3), w: tan![corner]![3]!, uvSign: sign,
    }));
  });
}
export function frameFaults(corners: Corner[]): string[] {
  const found: string[] = [];
  for (const c of corners) {
    const at = cornerName(c);
    const length = norm(c.tangent);
    if (Math.abs(length - 1) > 1e-6) found.push(`${at}: the tangent's length is ${length}`);
    const tn = dot(c.tangent, unit(c.normal));
    if (Math.abs(tn) > 1e-6) found.push(`${at}: t · n is ${tn}`);
    if (c.w !== 1 && c.w !== -1) found.push(`${at}: w is ${c.w}`);
    else if (c.uvSign !== 0 && c.w !== c.uvSign) found.push(`${at}: w is ${c.w} where its face's UV area has the sign ${c.uvSign}`);
    if (found.length >= 20) break;
  }
  return found;
}

export interface Named { mesh: number; prim: number; face: number; corner: number }
export function namedCorners(text: string): Named[] {
  return [...text.matchAll(/mesh (\d+) primitive (\d+) face (\d+) corner (\d+)/g)].map((m) => ({ mesh: Number(m[1]), prim: Number(m[2]), face: Number(m[3]), corner: Number(m[4]) }));
}
export const numbersIn = (text: string): number[] => [...text.matchAll(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/gi)].map((m) => Number(m[0]));
export const namesNear = (text: string, value: number, slack: number): boolean => numbersIn(text).some((n) => Math.abs(Math.abs(n) - value) <= slack);
export const namesNumber = (text: string, n: number): boolean => new RegExp(`(?<![\\d.])${n}(?![\\d]|\\.\\d)`).test(text);
