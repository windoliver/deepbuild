import type { Part } from '../927/gltf.ts';
import { cross, distanceToMesh, dot, rayHit, sub, type Tri, type V3 } from '../927/helpers.ts';

const SAME_PLANE = 1e-7;
const LINES = 40;
interface Plane { n: V3; d: number }
interface Solid { planes: Plane[]; points: V3[]; triangles: Tri[] }
export interface Gap { metres: number; at: V3; ray: { from: V3; dir: V3 } }

const plus = (a: V3, dir: V3, t: number): V3 => [a[0] + dir[0] * t, a[1] + dir[1] * t, a[2] + dir[2] * t];
const unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };

function solidOf(points: V3[]): Solid {
  const planes: Plane[] = [];
  const triangles: Tri[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < points.length; i += 1) for (let j = i + 1; j < points.length; j += 1) for (let k = j + 1; k < points.length; k += 1) {
    const normal = cross(sub(points[j]!, points[i]!), sub(points[k]!, points[i]!));
    if (Math.hypot(...normal) < 1e-9) continue;
    const up = unit(normal);
    const heights = points.map((p) => dot(up, p) - dot(up, points[i]!));
    const [low, high] = [Math.min(...heights), Math.max(...heights)];
    if (low < -SAME_PLANE && high > SAME_PLANE) continue;
    const n: V3 = high > SAME_PLANE ? [-up[0], -up[1], -up[2]] : up;
    const on = points.map((_, m) => m).filter((m) => Math.abs(heights[m]!) <= SAME_PLANE);
    const face = on.join();
    if (seen.has(face)) continue;
    seen.add(face);
    planes.push({ n, d: Math.max(...points.map((p) => dot(n, p))) });
    const centre = on.reduce((c, m): V3 => plus(c, points[m]!, 1 / on.length), [0, 0, 0] as V3);
    const u = unit(sub(points[on[0]!]!, centre)), v = cross(n, u);
    const turn = (m: number): number => Math.atan2(dot(sub(points[m]!, centre), v), dot(sub(points[m]!, centre), u));
    const loop = on.toSorted((a, b) => turn(a) - turn(b));
    for (let m = 1; m + 1 < loop.length; m += 1) triangles.push([loop[0]!, loop[m]!, loop[m + 1]!]);
  }
  return { planes, points, triangles };
}

function entry({ planes }: Solid, from: V3, dir: V3): number | null {
  let [enter, leave] = [0, Infinity];
  for (const { n, d } of planes) {
    const [height, along] = [dot(n, from) - d, dot(n, dir)];
    if (along === 0) { if (height > 0) return null; continue; }
    if (along < 0) enter = Math.max(enter, -height / along); else leave = Math.min(leave, -height / along);
  }
  return enter <= leave ? enter : null;
}
const toSolid = (p: V3, s: Solid): number => (s.planes.every(({ n, d }) => dot(n, p) <= d) ? 0 : distanceToMesh(p, s.points, s.triangles));

function raysAt(positions: V3[]): { from: V3; dir: V3 }[] {
  const [lo, hi] = [Math.min, Math.max].map((of) => [0, 1, 2].map((k) => positions.reduce((a, p) => of(a, p[k]!), positions[0]![k]!)));
  return [0, 1, 2].flatMap((axis) => [-1, 1].flatMap((sign) => Array.from({ length: LINES * LINES }, (_, i) => {
    const across = [(i % LINES) + 0.5, Math.floor(i / LINES) + 0.5];
    const from = [0, 1, 2].map((k) => (k === axis ? (sign > 0 ? lo![k]! - 1 : hi![k]! + 1) : lo![k]! + ((hi![k]! - lo![k]!) * across.shift()!) / LINES)) as V3;
    return { from, dir: [0, 1, 2].map((k) => (k === axis ? sign : 0)) as V3 };
  })));
}

export function worstGap({ positions, triangles }: Part, hulls: V3[][]): Gap {
  const solids = hulls.map(solidOf);
  let worst: Gap = { metres: 0, at: [0, 0, 0], ray: { from: [0, 0, 0], dir: [0, 0, 0] } };
  for (const ray of raysAt(positions)) {
    const drawn = rayHit(ray.from, ray.dir, positions, triangles);
    const met = solids.map((s) => entry(s, ray.from, ray.dir)).filter((t) => t !== null);
    const read = (at: V3, metres: number): void => { if (metres > worst.metres) worst = { metres, at, ray }; };
    if (drawn !== null) { const at = plus(ray.from, ray.dir, drawn); read(at, Math.min(...solids.map((s) => toSolid(at, s)))); }
    if (met.length > 0) { const at = plus(ray.from, ray.dir, Math.min(...met)); read(at, distanceToMesh(at, positions, triangles)); }
  }
  return worst;
}
