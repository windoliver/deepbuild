import { writeGlb } from '../../../packages/jobs/game/vehicle/glb.mjs';

const FLAT = 1e-6;
const sub = (a, b) => a.map((x, k) => x - b[k]);
const dot = (a, b) => a.reduce((s, x, k) => s + x * b[k], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => a.map((x) => x / Math.hypot(...a));

function facesOf(points) {
  const sides = new Map();
  points.forEach((a, i) => points.slice(i + 1).forEach((b, j) => points.slice(i + j + 2).forEach((c) => {
    const n = cross(sub(b, a), sub(c, a));
    if (Math.hypot(...n) < FLAT * FLAT) return;
    const out = unit(n);
    const over = points.map((p) => dot(out, sub(p, a)));
    const [low, high] = [Math.min(...over), Math.max(...over)];
    if (low < -FLAT && high > FLAT) return;
    const facing = high > FLAT ? out.map((x) => -x) : out;
    const side = [...facing, dot(facing, a)].map((x) => Math.round(x * 1e4)).join();
    const on = points.filter((_, k) => Math.abs(over[k]) <= FLAT);
    if (on.length > (sides.get(side)?.on.length ?? 0)) sides.set(side, { facing, on });
  })));
  return [...sides.values()].flatMap(({ facing, on }) => {
    const u = unit(sub(on[1], on[0]));
    const v = cross(facing, u);
    const spots = on.map((p) => ({ p, x: dot(p, u), y: dot(p, v) })).sort((a, b) => a.x - b.x || a.y - b.y);
    const outline = [spots, [...spots].reverse()].flatMap((row) => row.reduce((kept, c) => {
      while (kept.length > 1 && (kept.at(-1).x - kept.at(-2).x) * (c.y - kept.at(-2).y) - (kept.at(-1).y - kept.at(-2).y) * (c.x - kept.at(-2).x) <= FLAT * FLAT) kept.pop();
      return [...kept, c];
    }, []).slice(0, -1)).map(({ p }) => p);
    return outline.slice(1, -1).map((p, i) => [outline[0], p, outline[i + 2]]);
  });
}

const HUES = [[0.8, 0.22, 0.16], [0.12, 0.42, 0.72], [0.9, 0.66, 0.12], [0.2, 0.56, 0.3], [0.52, 0.28, 0.62], [0.86, 0.45, 0.14], [0.16, 0.6, 0.62], [0.62, 0.6, 0.56]];
const materials = HUES.map((hue, i) => ({ name: `hull ${i}`, pbrMetallicRoughness: { baseColorFactor: [...hue, 1], metallicFactor: 0, roughnessFactor: 0.9 } }));

export const hullsGlb = (sets) => writeGlb(Object.entries(sets).map(([name, hulls]) => ({
  name, children: hulls.map((points, i) => {
    const corners = facesOf(points).flat();
    return { name: `${name}_${i}`, primitives: [{ material: i % HUES.length, attributes: { POSITION: corners }, order: corners.map((_, k) => k) }] };
  }),
})), { json: { materials } });
