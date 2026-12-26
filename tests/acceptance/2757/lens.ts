export type V3 = [number, number, number];
export type Pair = [number, number];
export type Mapping = 'rectilinear' | 'stereographic' | 'equidistant';
export interface Plane { width: number; height: number; light: Float32Array }

const radians = (degrees: number): number => (degrees * Math.PI) / 180;
const SPREAD: Record<Mapping, (off: number) => number> = { rectilinear: Math.tan, stereographic: (off) => 2 * Math.tan(off / 2), equidistant: (off) => off };
const focalOf = (mapping: Mapping, fov: number, size: Pair): number => Math.max(...size) / 2 / SPREAD[mapping](radians(fov / 2));
const radiusOf = (mapping: Mapping, fov: number, size: Pair, off: number): number => focalOf(mapping, fov, size) * SPREAD[mapping](radians(off));
export const worldAt = (off: number, spoke: Pair, distance: number): V3 =>
  [distance * Math.sin(radians(off)) * spoke[0], -distance * Math.sin(radians(off)) * spoke[1], -distance * Math.cos(radians(off))];
export const pixelAt = (mapping: Mapping, fov: number, size: Pair, off: number, spoke: Pair): Pair => {
  const r = radiusOf(mapping, fov, size, off);
  return [size[0] / 2 + r * spoke[0], size[1] / 2 + r * spoke[1]];
};

interface Glow { centre: Pair; pixels: number }
export function glowsIn({ width, height, light }: Plane, level = 0.02): Glow[] {
  const seen = new Uint8Array(width * height); const found: Glow[] = [];
  for (let start = 0; start < light.length; start++) {
    if (seen[start] || light[start]! <= level) continue;
    let [sum, sx, sy, pixels] = [0, 0, 0, 0]; const stack = [start]; seen[start] = 1;
    while (stack.length) {
      const p = stack.pop()!; const x = p % width; const y = (p - x) / width; const v = light[p]!;
      sum += v; sx += v * (x + 0.5); sy += v * (y + 0.5); pixels += 1;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const [nx, ny] = [x + dx, y + dy]; const n = ny * width + nx;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height || seen[n] || light[n]! <= level) continue;
        seen[n] = 1; stack.push(n);
      }
    }
    found.push({ centre: [sx / sum, sy / sum], pixels });
  }
  return found;
}

export interface GridPoint { id: string; off: number; spoke: Pair }
export interface Placed { id: string; off: number; away: number; nearerTheCentre: number }
export function placedAgainst(plane: Plane, points: readonly GridPoint[], mapping: Mapping, fov: number): Placed[] {
  const size: Pair = [plane.width, plane.height]; const glows = glowsIn(plane);
  return points.map(({ id, off, spoke }) => {
    const want = pixelAt(mapping, fov, size, off, spoke);
    const away = (g: Glow): number => Math.hypot(g.centre[0] - want[0], g.centre[1] - want[1]);
    const nearest = [...glows].sort((a, b) => away(a) - away(b))[0];
    if (!nearest) return { id, off, away: Infinity, nearerTheCentre: 0 };
    const along = (nearest.centre[0] - size[0] / 2) * spoke[0] + (nearest.centre[1] - size[1] / 2) * spoke[1];
    return { id, off, away: away(nearest), nearerTheCentre: radiusOf(mapping, fov, size, off) - along };
  });
}
export const misplaced = (placed: readonly Placed[], most = 1): string[] => placed.filter((p) => !(p.away <= most))
  .map((p) => `the point ${p.id}, ${p.off}° off the axis, draws ${p.away.toFixed(1)} px from its place, ${p.nearerTheCentre.toFixed(1)} px nearer the center`);

export interface Axes { long: number; short: number; ratio: number; acrossOverAlong: number; centre: Pair }
export function axesOf(weights: readonly { x: number; y: number; w: number }[], spoke: Pair): Axes {
  const total = weights.reduce((s, p) => s + p.w, 0);
  const cx = weights.reduce((s, p) => s + p.w * p.x, 0) / total; const cy = weights.reduce((s, p) => s + p.w * p.y, 0) / total;
  let [xx, xy, yy] = [0, 0, 0];
  for (const { x, y, w } of weights) { xx += w * (x - cx) ** 2; xy += w * (x - cx) * (y - cy); yy += w * (y - cy) ** 2; }
  [xx, xy, yy] = [xx / total, xy / total, yy / total];
  const [mid, half] = [(xx + yy) / 2, Math.hypot((xx - yy) / 2, xy)];
  const spread = ([a, b]: Pair): number => Math.sqrt(a * a * xx + 2 * a * b * xy + b * b * yy);
  const [long, short] = [2 * Math.sqrt(mid + half), 2 * Math.sqrt(Math.max(0, mid - half))];
  return { long, short, ratio: long / short, acrossOverAlong: spread([-spoke[1], spoke[0]]) / spread(spoke), centre: [cx, cy] };
}
export function lightAround({ width, height, light }: Plane, [cx, cy]: Pair, reach: number): { x: number; y: number; w: number }[] {
  const out: { x: number; y: number; w: number }[] = [];
  for (let y = Math.max(0, Math.floor(cy - reach)); y < Math.min(height, Math.ceil(cy + reach)); y++)
    for (let x = Math.max(0, Math.floor(cx - reach)); x < Math.min(width, Math.ceil(cx + reach)); x++) out.push({ x: x + 0.5, y: y + 0.5, w: Math.max(0, light[y * width + x]!) });
  return out;
}
export const brightest = (around: readonly { x: number; y: number; w: number }[], count: number): { x: number; y: number; w: number }[] =>
  [...around].sort((a, b) => b.w - a.w).slice(0, count).filter((p) => p.w > 0).map(({ x, y }) => ({ x, y, w: 1 }));
export const minus = (a: Plane, b: Plane): Plane => ({ ...a, light: a.light.map((v, p) => v - b.light[p]!) });

const SOFT_EDGE_OF_A_BLUR_DISC = 2 / (3 * Math.PI);
export function edgeBlur(plane: Plane, glow: Glow): number {
  const around = lightAround(plane, glow.centre, Math.sqrt(glow.pixels / Math.PI) * 1.4 + 30);
  const core = lightAround(plane, glow.centre, 4).map((p) => p.w).sort((a, b) => a - b); const full = core[Math.floor(core.length / 2)]!;
  let [area, soft] = [0, 0];
  for (const { w } of around) { const v = Math.min(1, w / full); area += v; soft += Math.min(v, 1 - v); }
  return soft / (2 * Math.sqrt(Math.PI * area)) / SOFT_EDGE_OF_A_BLUR_DISC;
}
export const blurAdded = (blurred: number, sharp: number): number => Math.sqrt(Math.max(0, blurred ** 2 - sharp ** 2));
