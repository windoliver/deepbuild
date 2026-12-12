import { transform, type Unwrapped } from './glb.ts';

export type V2 = [number, number];
export interface Chart { item: string; faces: number[]; tris: V2[][] }
export interface Measured { charts: Chart[]; excluded: number[]; flipped: number[]; stretch: number[]; uvOf(face: number): V2[]; placedArea(face: number): number }

const cross2 = (a: V2, b: V2, c: V2): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const sub = (a: number[], b: number[]) => a.map((v, i) => v - b[i]!);
const norm = (v: number[]) => Math.hypot(...v);
const cross3 = (a: number[], b: number[]) => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];

export function uvTriangleArea(t: V2[]): number { return cross2(t[0]!, t[1]!, t[2]!) / 2; }

export function measure(u: Unwrapped, texelDensity: number, resolution: number): Measured {
  const uvOf = (k: number): V2[] => {
    const f = u.faces[k]!;
    const uv1 = u.prims[f.itemIndex]![f.prim]!.attributes.TEXCOORD_1;
    if (!uv1) throw Error(`item ${f.item}'s primitive ${f.prim} has no TEXCOORD_1`);
    if (uv1.componentType !== 5126 || uv1.type !== 'VEC2') throw Error(`item ${f.item}'s TEXCOORD_1 isn't FLOAT VEC2 (component type ${uv1.componentType}, ${uv1.type})`);
    return f.corners.map((c) => uv1.numbers(c) as V2);
  };
  const placedArea = (k: number): number => {
    const f = u.faces[k]!;
    const pos = u.prims[f.itemIndex]![f.prim]!.attributes.POSITION!;
    const m = u.items[f.itemIndex]!.matrix;
    const [a, b, c] = f.corners.map((i) => transform(m, pos.numbers(i)));
    return norm(cross3(sub(b!, a!), sub(c!, a!))) / 2;
  };
  const totals = new Map<string, number>();
  u.faces.forEach((f, k) => totals.set(f.item, (totals.get(f.item) ?? 0) + placedArea(k)));
  const excluded = u.faces.map((f, k) => (placedArea(k) <= 1e-12 * totals.get(f.item)! ? k : -1)).filter((k) => k >= 0);
  const kept = u.faces.map((_, k) => k).filter((k) => !excluded.includes(k));

  const parent = u.faces.map((_, k) => k);
  const find = (k: number): number => (parent[k] === k ? k : (parent[k] = find(parent[k]!)));
  const owner = new Map<string, number>();
  for (const k of kept) {
    const f = u.faces[k]!;
    for (const c of f.corners) {
      const key = `${f.itemIndex}/${f.prim}/${c}`;
      const o = owner.get(key);
      if (o === undefined) owner.set(key, k); else parent[find(k)] = find(o);
    }
  }
  const groups = new Map<number, number[]>();
  for (const k of kept) groups.set(find(k), [...(groups.get(find(k)) ?? []), k]);
  const charts: Chart[] = [...groups.values()].map((faces) => ({ item: u.faces[faces[0]!]!.item, faces, tris: faces.map(uvOf) }));

  const flipped: number[] = [];
  for (const item of new Set(kept.map((k) => u.faces[k]!.item))) {
    const mine = kept.filter((k) => u.faces[k]!.item === item);
    const signs = mine.map((k) => Math.sign(uvTriangleArea(uvOf(k))));
    const majority = signs.filter((s) => s > 0).length >= signs.filter((s) => s < 0).length ? 1 : -1;
    mine.forEach((k, i) => { if (signs[i] === -majority) flipped.push(k); });
  }
  const px = resolution * resolution;
  const stretch = u.faces.map((_, k) => excluded.includes(k) ? NaN : Math.abs((Math.abs(uvTriangleArea(uvOf(k))) * px) / (placedArea(k) * texelDensity * texelDensity) - 1));
  return { charts, excluded, flipped, stretch, uvOf, placedArea };
}

function separated(a: V2[], b: V2[], slack: number): boolean {
  for (const [p, q] of [[a, b], [b, a]] as const) {
    const orient = Math.sign(cross2(p[0]!, p[1]!, p[2]!));
    for (let i = 0; i < 3; i++) {
      const s = p[i]!; const e = p[(i + 1) % 3]!;
      const len = Math.hypot(e[0] - s[0], e[1] - s[1]) || 1;
      if (q.every((v) => (orient * cross2(s, e, v)) / len <= slack)) return true;
    }
  }
  return false;
}
export function trianglesOverlap(a: V2[], b: V2[]): boolean {
  if (Math.abs(uvTriangleArea(a)) < 1e-14 || Math.abs(uvTriangleArea(b)) < 1e-14) return false;
  return !separated(a, b, 1e-6);
}
export interface Pair { a: Chart; b: Chart; px: number }
export function overlappingPairs(charts: Chart[]): Pair[] {
  const pairs: Pair[] = [];
  for (let i = 0; i < charts.length; i++) for (let j = i + 1; j < charts.length; j++) {
    if (charts[i]!.tris.some((ta) => charts[j]!.tris.some((tb) => trianglesOverlap(ta, tb)))) pairs.push({ a: charts[i]!, b: charts[j]!, px: 0 });
  }
  return pairs;
}

export function namesNumber(text: string, n: number): boolean { return new RegExp(`(?<![\\d.])${n}(?![\\d]|\\.\\d)`).test(text); }
