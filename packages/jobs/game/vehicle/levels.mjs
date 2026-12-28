import { cross, dot } from './parts.mjs';

const POINTS = 256;
const sum = (list) => list.reduce((s, x) => s + x, 0);

export const RUNGS = Array.from({ length: 12 }, (_, k) => ({ ratio: Math.SQRT1_2 ** (k + 1) }));
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const along = (a, d, t) => [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t];
export const areaOf = ([a, b, c]) => Math.hypot(...cross(sub(b, a), sub(c, a))) / 2;
export const trianglesIn = (primitives) => sum(primitives.map(({ order }) => order.length / 3));
export const facesOf = (primitives) => primitives.flatMap(({ attributes: { POSITION: at }, order }) => Array.from({ length: order.length / 3 }, (_, i) => [0, 1, 2].map((k) => at[order[3 * i + k]])));

function nearest(p, [a, b, c]) {
  const [ab, ac, ap, bp, cp] = [sub(b, a), sub(c, a), sub(p, a), sub(p, b), sub(p, c)];
  const [d1, d2, d3, d4, d5, d6] = [dot(ab, ap), dot(ac, ap), dot(ab, bp), dot(ac, bp), dot(ab, cp), dot(ac, cp)];
  if (d1 <= 0 && d2 <= 0) return a;
  if (d3 >= 0 && d4 <= d3) return b;
  if (d6 >= 0 && d5 <= d6) return c;
  const [va, vb, vc] = [d3 * d6 - d5 * d4, d5 * d2 - d1 * d6, d1 * d4 - d3 * d2];
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return along(a, ab, d1 / (d1 - d3));
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return along(a, ac, d2 / (d2 - d6));
  if (va <= 0 && d4 >= d3 && d5 >= d6) return along(b, sub(c, b), (d4 - d3) / (d4 - d3 + d5 - d6));
  return along(along(a, ab, vb / (va + vb + vc)), ac, vc / (va + vb + vc));
}

export function meets([a, b, c]) {
  const [u, v] = [sub(b, a), sub(c, a)];
  return (from, way) => {
    const [p, s] = [cross(way, v), sub(from, a)];
    const [k, q] = [1 / dot(u, p), cross(s, u)];
    const [i, j, t] = [k * dot(s, p), k * dot(way, q), k * dot(v, q)];
    return i >= 0 && j >= 0 && i + j <= 1 && t > 0 ? t : Infinity;
  };
}

const apart = (a, b) => Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);

export function distanceTo(faces) {
  const balls = faces.filter(areaOf).map((face) => { const at = [0, 1, 2].map((k) => (face[0][k] + face[1][k] + face[2][k]) / 3); return { face, at, reach: Math.max(...face.map((q) => apart(q, at))) }; });
  return (p) => {
    let least = Infinity;
    for (const { face, at, reach } of balls) if (apart(p, at) - reach < least) least = Math.min(least, apart(p, nearest(p, face)));
    return least;
  };
}

function moved({ attributes: { POSITION: points } }, cut) {
  if (!cut?.order.length) return Infinity;
  const off = distanceTo(facesOf([cut]));
  const every = Math.max(1, points.length / POINTS);
  return Array.from({ length: Math.min(points.length, POINTS) }, (_, i) => off(points[Math.floor(i * every)])).reduce((m, d) => Math.max(m, d), 0);
}

export function cutter(rungs) {
  const at = rungs[0].map(() => 0);
  const next = rungs[0].map((given, k) => moved(given, rungs[1][k]));
  const cheapest = (own) => own.reduce((a, b) => (next[b] < next[a] ? b : a));
  return {
    now: () => at.map((rung, k) => rungs[rung][k]),
    least: (own) => trianglesIn(own.map((k) => rungs.findLast((rung) => rung[k].order.length)[k])),
    next: (own) => next[cheapest(own)],
    cut(own) {
      const k = cheapest(own);
      at[k] += 1;
      next[k] = moved(rungs[0][k], rungs[at[k] + 1]?.[k]);
    },
  };
}
