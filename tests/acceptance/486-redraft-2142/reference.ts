export type V3 = [number, number, number];

export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
export const rad = (d: number): number => (d * Math.PI) / 180;
export const deg = (r: number): number => (r * 180) / Math.PI;
export const angleBetween = (a: V3, b: V3): number => deg(Math.atan2(Math.hypot(...cross(unit(a), unit(b))), dot(unit(a), unit(b))));

export function rotate(rot: V3, v: V3): V3 {
  const [cx, sx] = [Math.cos(rad(rot[0])), Math.sin(rad(rot[0]))];
  const [cy, sy] = [Math.cos(rad(rot[1])), Math.sin(rad(rot[1]))];
  const [cz, sz] = [Math.cos(rad(rot[2])), Math.sin(rad(rot[2]))];
  const x1: V3 = [v[0], cx * v[1] - sx * v[2], sx * v[1] + cx * v[2]];
  const y1: V3 = [cy * x1[0] + sy * x1[2], x1[1], -sy * x1[0] + cy * x1[2]];
  return [cz * y1[0] - sz * y1[1], sz * y1[0] + cz * y1[1], y1[2]];
}
export const towardSun = (rot: V3): V3 => scale(rotate(rot, [0, 0, -1]), -1);

export interface Pinhole { position: V3; target: V3; fov: number; size: [number, number] }
export function basis(cam: Pinhole): { f: V3; r: V3; u: V3; focal: number } {
  const f = unit(sub(cam.target, cam.position));
  const r = unit(cross(f, [0, 1, 0]));
  return { f, r, u: cross(r, f), focal: Math.max(...cam.size) / 2 / Math.tan(rad(cam.fov) / 2) };
}
export function rayAt(cam: Pinhole, sx: number, sy: number): V3 {
  const { f, r, u, focal } = basis(cam);
  return unit(add(add(f, scale(r, (sx - cam.size[0] / 2) / focal)), scale(u, -(sy - cam.size[1] / 2) / focal)));
}

export interface TopFace { centre: V3; half: [number, number] }
export function hitOnTop(cam: Pinhole, face: TopFace, x: number, y: number, inset: number): V3 | null {
  const d = rayAt(cam, x + 0.5, y + 0.5);
  if (d[1] >= 0) return null;
  const t = (face.centre[1] - cam.position[1]) / d[1];
  const p = add(cam.position, scale(d, t));
  const inside = Math.abs(p[0] - face.centre[0]) <= face.half[0] - inset && Math.abs(p[2] - face.centre[2]) <= face.half[1] - inset;
  return inside ? p : null;
}

export function solve3(m: [V3, V3, V3], b: V3): V3 {
  const det = dot(m[0], cross(m[1], m[2]));
  const c0 = cross(m[1], m[2]); const c1 = cross(m[2], m[0]); const c2 = cross(m[0], m[1]);
  return scale(add(add(scale(c0, b[0]), scale(c1, b[1])), scale(c2, b[2])), 1 / det);
}
export const normalFromLambert = (towardSuns: [V3, V3, V3], radiance: V3): V3 => unit(solve3(towardSuns, radiance));

export const tiltedToward = (n: V3, toward: V3, degrees: number): V3 => unit(add(scale(unit(n), Math.cos(rad(degrees))), scale(unit(toward), Math.sin(rad(degrees)))));

export function ggx(nh: number, a2: number): number {
  const d = nh * nh * (a2 - 1) + 1;
  return a2 / (Math.PI * d * d);
}
export function smithHeightCorrelated(nl: number, nv: number, a2: number): number {
  return 0.5 / Math.max(nl * Math.sqrt(nv * nv * (1 - a2) + a2) + nv * Math.sqrt(nl * nl * (1 - a2) + a2), 1e-6);
}
export const schlick5 = (vh: number): number => Math.pow(1 - vh, 5);

export interface CoatPlate { plateNormal: V3; coatNormal: V3; baseNormal: V3; baseRoughness: number; coatRoughness: number; coat: number }
export function coatRadiance(s: CoatPlate, l: V3, v: V3): number {
  const h = unit(add(l, v));
  const vh = Math.max(dot(v, h), 0);
  const ca = Math.max(s.coatRoughness * s.coatRoughness, 0.002);
  const fc = (0.04 + 0.96 * schlick5(vh)) * s.coat;
  return ggx(Math.max(dot(s.coatNormal, h), 0), ca * ca) * 0.25 / Math.max(vh * vh, 1e-4) * fc * Math.max(dot(s.coatNormal, l), 0);
}
export function baseRedLessGreen(s: CoatPlate, l: V3, v: V3): number {
  const n = s.baseNormal;
  const h = unit(add(l, v));
  const nl = Math.max(dot(n, l), 1e-4); const nv = Math.max(dot(n, v), 1e-4);
  if (dot(n, l) <= 0) return 0;
  const vh = Math.max(dot(v, h), 0);
  const r = Math.max(s.baseRoughness, 0.045);
  const a2 = r * r * r * r;
  const dVis = ggx(Math.max(dot(n, h), 0), a2) * smithHeightCorrelated(nl, nv, a2);
  const fc = (0.04 + 0.96 * schlick5(vh)) * s.coat;
  return dVis * (1 - schlick5(vh)) * (1 - fc) * nl;
}

export interface Weighted { v: V3; weight: number }
export function peakDirection(samples: readonly Weighted[], share: number): { direction: V3; count: number } {
  const top = samples.reduce((m, s) => Math.max(m, s.weight), -Infinity);
  let sum: V3 = [0, 0, 0]; let count = 0;
  for (const s of samples) {
    if (s.weight < share * top) continue;
    sum = add(sum, scale(s.v, s.weight));
    count++;
  }
  return { direction: unit(sum), count };
}
export const halfVector = (towardLight: V3, towardEye: V3): V3 => unit(add(towardLight, towardEye));
