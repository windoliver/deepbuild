export type V3 = [number, number, number];
export interface Box { centre: V3; size: V3 }

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const length = (a: V3): number => Math.hypot(a[0], a[1], a[2]);

function hitBox(o: V3, d: V3, b: Box): [number, number] | null {
  let t0 = -Infinity; let t1 = Infinity;
  for (let k = 0; k < 3; k++) {
    const h = b.size[k]! / 2; const lo = o[k]! - b.centre[k]!;
    if (Math.abs(d[k]!) < 1e-15) { if (Math.abs(lo) > h) return null; continue; }
    let a = (-h - lo) / d[k]!; let c = (h - lo) / d[k]!;
    if (a > c) [a, c] = [c, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, c);
  }
  return t0 <= t1 && t1 > 0 ? [t0, t1] : null;
}

function segmentBlocked(p: V3, q: V3, boxes: readonly Box[]): boolean {
  const d = sub(q, p); const len = length(d); const u = scale(d, 1 / len);
  return boxes.some((b) => { const h = hitBox(p, u, b); return h !== null && h[1] > 1e-9 && h[0] < len - 1e-9; });
}

function rayBlockedWithin(p: V3, u: V3, reach: number, boxes: readonly Box[]): boolean {
  return boxes.some((b) => { const h = hitBox(p, u, b); return h !== null && h[1] > 1e-9 && Math.max(h[0], 0) < reach; });
}

export interface RectLight { centre: V3; size: [number, number]; radiance: number }

function cornerFactor(a: number, b: number, h: number): number {
  const X = a / h; const Y = b / h;
  const sx = Math.sqrt(1 + X * X); const sy = Math.sqrt(1 + Y * Y);
  return ((X / sx) * Math.atan(Y / sx) + (Y / sy) * Math.atan(X / sy)) / (2 * Math.PI);
}

export function unoccludedFloorIrradiance(light: RectLight, p: V3): number {
  const h = light.centre[2] - p[2];
  const x1 = light.centre[0] - light.size[0] / 2 - p[0]; const x2 = light.centre[0] + light.size[0] / 2 - p[0];
  const y1 = light.centre[1] - light.size[1] / 2 - p[1]; const y2 = light.centre[1] + light.size[1] / 2 - p[1];
  const f = cornerFactor(x2, y2, h) - cornerFactor(x1, y2, h) - cornerFactor(x2, y1, h) + cornerFactor(x1, y1, h);
  return Math.PI * light.radiance * f;
}

export function pathTracedFloorIrradiance(light: RectLight, p: V3, boxes: readonly Box[], cells: number): number {
  const [w, h] = light.size; const dA = (w * h) / (cells * cells);
  let sum = 0;
  for (let i = 0; i < cells; i++) for (let j = 0; j < cells; j++) {
    const q: V3 = [light.centre[0] - w / 2 + ((i + 0.5) * w) / cells, light.centre[1] - h / 2 + ((j + 0.5) * h) / cells, light.centre[2]];
    if (segmentBlocked(p, q, boxes)) continue;
    const d = sub(q, p); const r2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
    sum += (d[2] * d[2]) / (r2 * r2);
  }
  return light.radiance * sum * dA;
}

function concentric(a: number, b: number): [number, number] {
  const x = 2 * a - 1; const y = 2 * b - 1;
  if (x === 0 && y === 0) return [0, 0];
  if (Math.abs(x) > Math.abs(y)) { const phi = (Math.PI / 4) * (y / x); return [x * Math.cos(phi), x * Math.sin(phi)]; }
  const phi = Math.PI / 2 - (Math.PI / 4) * (x / y);
  return [y * Math.cos(phi), y * Math.sin(phi)];
}

export function ambientOcclusion(p: V3, reach: number, boxes: readonly Box[], cells: number): number {
  let open = 0;
  for (let i = 0; i < cells; i++) for (let j = 0; j < cells; j++) {
    const [dx, dy] = concentric((i + 0.5) / cells, (j + 0.5) / cells);
    const dz = Math.sqrt(Math.max(0, 1 - dx * dx - dy * dy));
    if (!rayBlockedWithin(p, [dx, dy, dz], reach, boxes)) open++;
  }
  return open / (cells * cells);
}

export function distanceToBox(p: V3, b: Box): number {
  const d = [0, 1, 2].map((k) => Math.max(Math.abs(p[k]! - b.centre[k]!) - b.size[k]! / 2, 0));
  return Math.hypot(d[0]!, d[1]!, d[2]!);
}

export function penumbraWidth(profile: readonly number[], step: number): number {
  return 6 * step * profile.reduce((s, v) => { const c = Math.min(Math.max(v, 0), 1); return s + c * (1 - c); }, 0);
}

export interface OrthoView { target: V3; width: number; size: [number, number] }
export function pixelOf(view: OrthoView, x: number, y: number): [number, number] {
  const k = view.size[0] / view.width;
  return [view.size[0] / 2 + (x - view.target[0]) * k - 0.5, view.size[1] / 2 - (y - view.target[1]) * k - 0.5];
}
export function pointOf(view: OrthoView, px: number, py: number): [number, number] {
  const k = view.size[0] / view.width;
  return [(px + 0.5 - view.size[0] / 2) / k + view.target[0], (view.size[1] / 2 - py - 0.5) / k + view.target[1]];
}
