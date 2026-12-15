import { createHash } from 'node:crypto';

export type V3 = [number, number, number];
export type V2 = [number, number];
export type Tri = [number, number, number];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const dist = (a: V3, b: V3): number => length(sub(a, b));
export const fmt = (x: number): string => String(Number(x.toPrecision(10)));
export const fmtV = (v: readonly number[]): string => `(${v.map(fmt).join(', ')})`;

export const WELD = 1e-6;
export const weldKey = (p: readonly number[]): string => p.map((x) => Math.round(x / WELD)).join(',');
export interface Welded { ids: number[]; points: V3[] }
export function weld(positions: V3[]): Welded {
  const at = new Map<string, number>();
  const points: V3[] = [];
  const ids = positions.map((p) => {
    const k = weldKey(p);
    let id = at.get(k);
    if (id === undefined) { id = points.length; at.set(k, id); points.push(p); }
    return id;
  });
  return { ids, points };
}
export const triAt = (indices: number[], t: number): Tri => [indices[3 * t]!, indices[3 * t + 1]!, indices[3 * t + 2]!];
export function weldedTriangles(indices: number[], ids: number[]): Tri[] {
  const out: Tri[] = [];
  for (let t = 0; 3 * t + 2 < indices.length; t++) {
    const [a, b, c] = triAt(indices, t).map((i) => ids[i]!) as Tri;
    if (a === b || b === c || c === a) continue;
    out.push([a, b, c]);
  }
  return out;
}
export const triArea = (a: V3, b: V3, c: V3): number => length(cross(sub(b, a), sub(c, a))) / 2;
export function volumeOf(points: V3[], tris: Tri[]): number {
  let s = 0;
  for (const [a, b, c] of tris) s += dot(points[a]!, cross(points[b]!, points[c]!)) / 6;
  return s;
}

export const segmentKey = (a: readonly number[], b: readonly number[]): string => [weldKey(a), weldKey(b)].sort().join('|');
export function faceEdges(positions: V3[], indices: number[], faces: number[]): Set<string> {
  const on = new Map<string, number[]>();
  for (let t = 0; 3 * t + 2 < indices.length; t++) {
    const [a, b, c] = triAt(indices, t).map((i) => positions[i]!) as [V3, V3, V3];
    for (const [p, q] of [[a, b], [b, c], [c, a]] as [V3, V3][]) {
      if (weldKey(p) === weldKey(q)) continue;
      const k = segmentKey(p, q);
      on.set(k, [...(on.get(k) ?? []), faces[t]!]);
    }
  }
  return new Set([...on].filter(([, f]) => !(f.length === 2 && f[0] === f[1])).map(([k]) => k));
}

export const positionHash = (positions: V3[]): string =>
  createHash('sha256').update([...new Set(positions.map(weldKey))].sort().join(';')).digest('hex');

export function roundProfile(segments: number): V2[] {
  return Array.from({ length: segments + 1 }, (_, k) => {
    const a = (k * Math.PI) / (2 * segments);
    return [Math.cos(a), Math.sin(a)] as V2;
  });
}
export const depthOf = (offset: number, width: number): number => width * (1 - offset);

export function symmetricProfile(half: V2[]): V2[] {
  return [...half, ...[...half].reverse().map(([u, v]) => [v, u] as V2)];
}

export const AXES = 'xyz';
export const sideSign = (side: 0 | 1): string => (side ? '+' : '−');
export function boxEdgeName(along: number, a: number, sa: 0 | 1, b: number, sb: 0 | 1): string {
  const [first, second] = a < b ? [[a, sa], [b, sb]] as const : [[b, sb], [a, sa]] as const;
  return `the edge along ${AXES[along]} at ${AXES[first[0]]}${sideSign(first[1])} ${AXES[second[0]]}${sideSign(second[1])}`;
}
