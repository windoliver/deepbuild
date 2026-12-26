import { accessorBytes, positionsOf, type Glb, type Json, type V3 } from '../936-redraft-b/gltf.ts';
import type { Triangle } from './car.ts';

export interface DrawnPart { pivot: V3; triangles: Triangle[] }

const plus = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const times = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const area = ([a, b, c]: Triangle): number => Math.hypot(...cross(minus(b, a), minus(c, a))) / 2;

function indicesOf(g: Glb, p: Json, count: number): number[] {
  if (p.indices === undefined) return Array.from({ length: count }, (_, i) => i);
  const bytes = accessorBytes(g, p.indices);
  const wide = g.json.accessors[p.indices].componentType;
  if (wide === 5125) return Array.from({ length: bytes.length / 4 }, (_, i) => bytes.readUInt32LE(i * 4));
  if (wide === 5123) return Array.from({ length: bytes.length / 2 }, (_, i) => bytes.readUInt16LE(i * 2));
  return Array.from(bytes);
}

function trianglesOf(g: Glb, mesh: number): Triangle[] {
  return (g.json.meshes[mesh].primitives as Json[]).flatMap((p) => {
    const flat = positionsOf(g, p.attributes.POSITION);
    const at = (i: number): V3 => [flat[i * 3]!, flat[i * 3 + 1]!, flat[i * 3 + 2]!];
    const order = indicesOf(g, p, flat.length / 3);
    return Array.from({ length: order.length / 3 }, (_, t): Triangle => [at(order[t * 3]!), at(order[t * 3 + 1]!), at(order[t * 3 + 2]!)]);
  });
}

export function drawnParts(g: Glb, root: string): Map<string, DrawnPart> {
  const nodes = g.json.nodes as Json[];
  const top = nodes.find((n) => n.name === root);
  if (!top) throw Error(`the asset holds no root node ${root}, only ${nodes.map((n) => String(n.name)).join(', ')}`);
  return new Map(((top.children ?? []) as number[]).map((c) => [String(nodes[c]!.name), {
    pivot: plus((top.translation ?? [0, 0, 0]) as V3, (nodes[c]!.translation ?? [0, 0, 0]) as V3),
    triangles: nodes[c]!.mesh === undefined ? [] : trianglesOf(g, nodes[c]!.mesh),
  }]));
}

function distanceTo(p: V3, [a, b, c]: Triangle): number {
  const [ab, ac, ap] = [minus(b, a), minus(c, a), minus(p, a)];
  const n = cross(ab, ac);
  const nn = dot(n, n);
  const v = nn > 0 ? dot(cross(ap, ac), n) / nn : -1;
  const w = nn > 0 ? dot(cross(ab, ap), n) / nn : -1;
  if (v >= 0 && w >= 0 && v + w <= 1) return Math.abs(dot(ap, n)) / Math.sqrt(nn);
  return Math.min(...([[a, b], [b, c], [c, a]] as const).map(([s, e]) => {
    const edge = minus(e, s);
    const along = Math.min(1, Math.max(0, dot(minus(p, s), edge) / (dot(edge, edge) || 1)));
    return Math.hypot(...minus(p, plus(s, times(edge, along))));
  }));
}
export const distance = (p: V3, surface: Triangle[]): number => surface.reduce((least, t) => Math.min(least, distanceTo(p, t)), Infinity);

export function sampled(surface: Triangle[], count: number): V3[] {
  const areas = surface.map(area);
  const total = areas.reduce((a, b) => a + b, 0);
  let [t, walked] = [0, areas[0]!];
  return Array.from({ length: count }, (_, k) => {
    while (walked < ((k + 0.5) / count) * total && t < surface.length - 1) walked += areas[t += 1]!;
    const [r, s] = [((k + 1) * 0.6180339887498949) % 1, ((k + 1) * 0.7548776662466927) % 1];
    const [u, v] = r + s > 1 ? [1 - r, 1 - s] : [r, s];
    const [a, b, c] = surface[t]!;
    return plus(a, plus(times(minus(b, a), u), times(minus(c, a), v)));
  });
}

export function turnedAboutAxle([x, y, z]: V3, turn: number): V3 {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  return [x, y * c - z * s, y * s + z * c];
}
export const farthestAfterTurn = (wheel: Triangle[], points: number, turn: number): number =>
  Math.max(...sampled(wheel, points).map((p) => distance(turnedAboutAxle(p, turn), wheel)));

export function axleToPivot(wheel: Triangle[]): number {
  const total = wheel.reduce((sum, t) => sum + area(t), 0);
  const centre = wheel.reduce((sum, t) => plus(sum, times(plus(t[0], plus(t[1], t[2])), area(t) / 3 / total)), [0, 0, 0] as V3);
  return Math.hypot(centre[1], centre[2]);
}
export const drawnRadius = (wheel: Triangle[]): number => wheel.flat().reduce((far, [, y, z]) => Math.max(far, Math.hypot(y, z)), 0);
export const lowest = (part: DrawnPart): number => part.triangles.flat().reduce((low, p) => Math.min(low, p[1] + part.pivot[1]), Infinity);
export const farthestFromMirror = (body: Triangle[]): number =>
  Math.max(...[...new Map(body.flat().map((p) => [p.join(), p])).values()].map(([x, y, z]) => distance([-x, y, z], body)));
