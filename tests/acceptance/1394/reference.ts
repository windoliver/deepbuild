import type { Grid } from './fixtures.ts';
import { HALL } from './fixtures.ts';
import { extinction, luminance, type Medium, type Picture, type Size, type V3 } from './helpers.ts';

export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const along = (o: V3, d: V3, t: number): V3 => [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: V3): V3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
export function slab(o: V3, d: V3, center: V3, size: V3): [number, number] | null {
  let t0 = -Infinity; let t1 = Infinity;
  for (let k = 0; k < 3; k++) {
    const lo = center[k]! - size[k]! / 2 - o[k]!; const hi = center[k]! + size[k]! / 2 - o[k]!;
    if (Math.abs(d[k]!) < 1e-12) { if (lo > 0 || hi < 0) return null; continue; }
    t0 = Math.max(t0, Math.min(lo / d[k]!, hi / d[k]!)); t1 = Math.min(t1, Math.max(lo / d[k]!, hi / d[k]!));
  }
  return t0 < t1 && t1 > 0 ? [Math.max(0, t0), t1] : null;
}

const clampIndex = (i: number, n: number): number => (i < 0 ? 0 : i >= n ? n - 1 : i);
export function trilinear(g: Grid, u: number, v: number, w: number): number {
  const [nx, ny, nz] = g.dims; const x = u * nx - 0.5; const y = v * ny - 0.5; const z = w * nz - 0.5;
  const i = Math.floor(x); const j = Math.floor(y); const k = Math.floor(z); const fx = x - i; const fy = y - j; const fz = z - k;
  const i0 = clampIndex(i, nx); const i1 = clampIndex(i + 1, nx); const j0 = clampIndex(j, ny) * nx; const j1 = clampIndex(j + 1, ny) * nx;
  const k0 = clampIndex(k, nz) * nx * ny; const k1 = clampIndex(k + 1, nz) * nx * ny; const a = g.values;
  const low = (a[k0 + j0 + i0]! * (1 - fx) + a[k0 + j0 + i1]! * fx) * (1 - fy) + (a[k0 + j1 + i0]! * (1 - fx) + a[k0 + j1 + i1]! * fx) * fy;
  const high = (a[k1 + j0 + i0]! * (1 - fx) + a[k1 + j0 + i1]! * fx) * (1 - fy) + (a[k1 + j1 + i0]! * (1 - fx) + a[k1 + j1 + i1]! * fx) * fy;
  return low * (1 - fz) + high * fz;
}
export function hullOf(g: Grid, i: number, j: number, k: number): number {
  let most = 0; const [nx, ny, nz] = g.dims;
  for (let c = -1; c <= 1; c++) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) most = Math.max(most, g.values[(clampIndex(k + c, nz) * ny + clampIndex(j + b, ny)) * nx + clampIndex(i + a, nx)]!);
  return most;
}
export function stratifiedTransmittance(g: Grid, size: V3, sigma: number, origin: V3, dir: V3, samples: number): { transmittance: number; tau: number } {
  const [t0, t1] = slab(origin, dir, [0, 0, 0], size)!; const next = seeded(20_260); const step = (t1 - t0) / samples; let sum = 0;
  for (let n = 0; n < samples; n++) {
    const t = t0 + (n + next()) * step;
    sum += trilinear(g, (origin[0] + dir[0] * t) / size[0] + 0.5, (origin[1] + dir[1] * t) / size[1] + 0.5, (origin[2] + dir[2] * t) / size[2] + 0.5);
  }
  const tau = sigma * sum * step;
  return { transmittance: Math.exp(-tau), tau };
}

export interface Shares { transmitted: number; scattered: number; absorbed: number }
export function analogSphere(sigmaA: number, sigmaS: number, g: number, radius: number, origin: V3, dir: V3, samples: number, seed: number): Shares {
  const next = seeded(seed); const sigma = sigmaA + sigmaS; const counts = [0, 0, 0];
  const exitOf = (p: V3, d: V3): [number, number] => { const b = dot(p, d); const s = Math.sqrt(Math.max(0, b * b - dot(p, p) + radius * radius)); return [-b - s, -b + s]; };
  for (let n = 0; n < samples; n++) {
    let d = dir; let p = along(origin, d, exitOf(origin, d)[0]); let scatters = 0;
    for (;;) {
      const t = -Math.log(1 - next()) / sigma;
      if (t >= exitOf(p, d)[1]) { counts[scatters ? 1 : 0]! += 1; break; }
      p = along(p, d, t);
      if (next() * sigma < sigmaA) { counts[2]! += 1; break; }
      scatters += 1;
      const q = (1 - g * g) / (1 + g * (2 * next() - 1)); const mu = Math.max(-1, Math.min(1, g === 0 ? 2 * next() - 1 : (1 + g * g - q * q) / (2 * g)));
      const phi = 2 * Math.PI * next(); const sin = Math.sqrt(1 - mu * mu);
      const x = unit(cross(Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], d)); const y = cross(d, x);
      d = unit([0, 1, 2].map((k) => d[k]! * mu + sin * (x[k]! * Math.cos(phi) + y[k]! * Math.sin(phi))) as V3);
    }
  }
  return { transmitted: counts[0]! / samples, scattered: counts[1]! / samples, absorbed: counts[2]! / samples };
}

export function hallRay(x: number, y: number, size: Size = HALL.size): V3 {
  const f = unit(sub(HALL.target, HALL.eye)); const r = unit(cross(f, [0, 1, 0])); const u = cross(r, f);
  const focal = Math.max(...size) / 2 / Math.tan((HALL.fov * Math.PI) / 360); const a = (x - size[0] / 2) / focal; const b = -(y - size[1] / 2) / focal;
  return unit([0, 1, 2].map((k) => f[k]! + r[k]! * a + u[k]! * b) as V3);
}
export const hallSpan = (d: V3): number => { const s = slab(HALL.eye, d, HALL.fog.center, HALL.fog.size); return s ? s[1] - s[0] : 0; };
export function hallSingleScatter(px: number, py: number, grid = 6, steps = 600): V3 {
  const e = (HALL.elevation * Math.PI) / 180; const toSun: V3 = [0, Math.sin(e), Math.cos(e)]; const sigma = extinction(HALL.medium as Medium); const sum: V3 = [0, 0, 0];
  for (let a = 0; a < grid; a++) for (let b = 0; b < grid; b++) {
    const d = hallRay(px + (a + 0.5) / grid, py + (b + 0.5) / grid); const s = slab(HALL.eye, d, HALL.fog.center, HALL.fog.size);
    if (!s) continue;
    const ds = (s[1] - s[0]) / steps;
    for (let n = 0; n < steps; n++) {
      const t = (n + 0.5) * ds; const p = along(HALL.eye, d, s[0] + t);
      if (HALL.slats.some((x) => slab(p, toSun, [x, HALL.slat.y, HALL.slat.z], HALL.slat.size))) continue;
      const lit = slab(p, toSun, HALL.fog.center, HALL.fog.size)?.[1] ?? 0;
      for (let c = 0; c < 3; c++) sum[c]! += (HALL.medium.sigma_s[c]! * HALL.lux * Math.exp(-sigma[c]! * (t + lit)) * ds) / (4 * Math.PI * grid * grid);
    }
  }
  return sum;
}

const encode = (v: number): number => { const l = Math.max(0, Math.min(1, v)); return l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055; };
export function labOf(c: V3): V3 {
  const [r, g, b] = c.map((v) => Math.max(0, Math.min(1, v))) as V3; const f = (t: number): number => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
  const x = f((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047); const y = f(0.2126729 * r + 0.7151522 * g + 0.072175 * b); const z = f((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
export function deltaE2000(p: V3, q: V3): number {
  const rad = Math.PI / 180; const cBar = (Math.hypot(p[1], p[2]) + Math.hypot(q[1], q[2])) / 2; const g = 0.5 * (1 - Math.sqrt(cBar ** 7 / (cBar ** 7 + 25 ** 7)));
  const [a1, a2] = [p[1] * (1 + g), q[1] * (1 + g)]; const [c1, c2] = [Math.hypot(a1, p[2]), Math.hypot(a2, q[2])];
  const hue = (b: number, a: number): number => (a === 0 && b === 0 ? 0 : (Math.atan2(b, a) / rad + 360) % 360); const [h1, h2] = [hue(p[2], a1), hue(q[2], a2)];
  let dh = h2 - h1; if (c1 * c2 === 0) dh = 0; else if (dh > 180) dh -= 360; else if (dh < -180) dh += 360;
  const dL = q[0] - p[0]; const dC = c2 - c1; const dH = 2 * Math.sqrt(c1 * c2) * Math.sin((dh / 2) * rad); const L = (p[0] + q[0]) / 2; const C = (c1 + c2) / 2;
  const h = c1 * c2 === 0 ? h1 + h2 : Math.abs(h1 - h2) <= 180 ? (h1 + h2) / 2 : h1 + h2 < 360 ? (h1 + h2 + 360) / 2 : (h1 + h2 - 360) / 2;
  const T = 1 - 0.17 * Math.cos((h - 30) * rad) + 0.24 * Math.cos(2 * h * rad) + 0.32 * Math.cos((3 * h + 6) * rad) - 0.2 * Math.cos((4 * h - 63) * rad);
  const sL = 1 + (0.015 * (L - 50) ** 2) / Math.sqrt(20 + (L - 50) ** 2); const sC = 1 + 0.045 * C; const sH = 1 + 0.015 * C * T;
  const rT = -2 * Math.sqrt(C ** 7 / (C ** 7 + 25 ** 7)) * Math.sin(60 * Math.exp(-(((h - 275) / 25) ** 2)) * rad);
  return Math.sqrt((dL / sL) ** 2 + (dC / sC) ** 2 + (dH / sH) ** 2 + rT * (dC / sC) * (dH / sH));
}
export const colorGap = (a: V3, b: V3): number => deltaE2000(labOf(a), labOf(b));

export interface Rect { x0: number; y0: number; x1: number; y1: number }
export function ssim(a: Picture, b: Picture, r: Rect): number {
  const window = 11; const weights: number[] = []; let total = 0;
  for (let j = 0; j < window; j++) for (let i = 0; i < window; i++) { const w = Math.exp(-((i - 5) ** 2 + (j - 5) ** 2) / (2 * 1.5 ** 2)); weights.push(w); total += w; }
  const plane = (p: Picture): number[] => { const v: number[] = []; for (let y = r.y0; y < r.y1; y++) for (let x = r.x0; x < r.x1; x++) v.push(encode(luminance(p(x, y)))); return v; };
  const [va, vb] = [plane(a), plane(b)]; const wide = r.x1 - r.x0; const [c1, c2] = [0.01 ** 2, 0.03 ** 2]; let sum = 0; let count = 0;
  for (let y = 0; y + window <= r.y1 - r.y0; y++) for (let x = 0; x + window <= wide; x++) {
    let ma = 0; let mb = 0; let aa = 0; let bb = 0; let ab = 0;
    for (let j = 0; j < window; j++) for (let i = 0; i < window; i++) {
      const w = weights[j * window + i]! / total; const p = va[(y + j) * wide + x + i]!; const q = vb[(y + j) * wide + x + i]!;
      ma += w * p; mb += w * q; aa += w * p * p; bb += w * q * q; ab += w * p * q;
    }
    sum += ((2 * ma * mb + c1) * (2 * (ab - ma * mb) + c2)) / ((ma * ma + mb * mb + c1) * (aa - ma * ma + bb - mb * mb + c2)); count += 1;
  }
  return sum / count;
}
export const meanLog2 = (p: Picture, size: Size): number => {
  let sum = 0;
  for (let y = 0; y < size[1]; y++) for (let x = 0; x < size[0]; x++) sum += Math.log2(Math.max(0, luminance(p(x, y))) + 1e-3);
  return sum / (size[0] * size[1]);
};
