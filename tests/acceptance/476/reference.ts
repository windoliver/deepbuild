export type V3 = [number, number, number];
export type Rgb = [number, number, number];

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const length = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: V3): V3 => scale(a, 1 / length(a));
export const rad = (deg: number): number => (deg * Math.PI) / 180;
const map3 = (f: (i: number) => number): Rgb => [f(0), f(1), f(2)];
const sq = (x: number): number => x * x;

export interface Box { centre: V3; size: V3 }
export interface Hit { t: number; normal: V3 }
export function hitBox(o: V3, d: V3, b: Box): Hit | null {
  let t0 = -Infinity; let t1 = Infinity; let axis = 0;
  for (let k = 0; k < 3; k++) {
    const h = b.size[k]! / 2; const lo = o[k]! - b.centre[k]!;
    if (Math.abs(d[k]!) < 1e-15) { if (Math.abs(lo) > h) return null; continue; }
    let a = (-h - lo) / d[k]!; let c = (h - lo) / d[k]!;
    if (a > c) [a, c] = [c, a];
    if (a > t0) { t0 = a; axis = k; }
    t1 = Math.min(t1, c);
  }
  if (!(t0 <= t1) || t0 <= 1e-9) return null;
  const normal: V3 = [0, 0, 0];
  normal[axis] = d[axis]! > 0 ? -1 : 1;
  return { t: t0, normal };
}
export interface Sphere { centre: V3; radius: number }
export function hitSphere(o: V3, d: V3, s: Sphere): number | null {
  const oc = sub(o, s.centre); const b = dot(oc, d); const c = dot(oc, oc) - s.radius * s.radius;
  const disc = b * b - c;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  return t > 1e-9 ? t : null;
}
export function segmentBlocked(a: V3, b: V3, boxes: readonly Box[], spheres: readonly Sphere[] = []): boolean {
  const d = sub(b, a); const len = length(d); const u = scale(d, 1 / len);
  return boxes.some((x) => { const h = hitBox(a, u, x); return h !== null && h.t < len - 1e-9; })
    || spheres.some((s) => { const t = hitSphere(a, u, s); return t !== null && t < len - 1e-9; });
}

export interface PointLight { pos: V3; power: number; range: number }
export function pointIlluminance(light: PointLight, at: V3): number {
  const d = length(sub(light.pos, at));
  const fade = sq(Math.max(0, 1 - (d / light.range) ** 4));
  return (light.power / (4 * Math.PI) / (d * d)) * fade;
}

export const ggxD = (nh: number, a: number): number => (a * a) / (Math.PI * sq(nh * nh * (a * a - 1) + 1));
export function smithV(nl: number, nv: number, a: number): number {
  const a2 = a * a;
  return 0.5 / (nl * Math.sqrt(nv * nv * (1 - a2) + a2) + nv * Math.sqrt(nl * nl * (1 - a2) + a2));
}
export const schlick = (f0: number, f90: number, c: number): number => f0 + (f90 - f0) * (1 - c) ** 5;

function halfVectorAbout(n: V3, u1: number, u2: number, a: number): V3 {
  const tan2 = (a * a * u1) / (1 - u1);
  const ct = 1 / Math.sqrt(1 + tan2); const st = Math.sqrt(Math.max(0, 1 - ct * ct)); const ph = 2 * Math.PI * u2;
  const t = unit(Math.abs(n[2]) < 0.9 ? [-n[1], n[0], 0] : [0, -n[2], n[1]]);
  const b: V3 = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]];
  return unit(add(add(scale(t, st * Math.cos(ph)), scale(b, st * Math.sin(ph))), scale(n, ct)));
}

function albedoIntegral(nv: number, a: number): number {
  const n: V3 = [0, 0, 1]; const v: V3 = [Math.sqrt(Math.max(0, 1 - nv * nv)), 0, nv];
  const N = 192; let sum = 0;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const h = halfVectorAbout(n, (i + 0.5) / N, (j + 0.5) / N, a);
    const vh = dot(v, h); if (vh <= 0) continue;
    const l = sub(scale(h, 2 * vh), v); const nl = l[2]; if (nl <= 0) continue;
    sum += (4 * smithV(nl, nv, a) * nl * vh) / h[2];
  }
  return sum / (N * N);
}
const ALBEDO_STEPS = 128;
const albedos = new Map<number, Float64Array>();
export function lobeAlbedo(nv: number, a: number): number {
  let table = albedos.get(a);
  if (!table) {
    table = Float64Array.from({ length: ALBEDO_STEPS + 1 }, (_, k) => albedoIntegral(Math.max(k / ALBEDO_STEPS, 1e-3), a));
    albedos.set(a, table);
  }
  const x = Math.min(Math.max(nv, 0), 1) * ALBEDO_STEPS; const k = Math.min(Math.floor(x), ALBEDO_STEPS - 1); const f = x - k;
  return table[k]! * (1 - f) + table[k + 1]! * f;
}

export interface Lobe { roughness: number; f0: Rgb; f90: number }
export const dielectricF0 = (ior: number, specularColor: Rgb, specularLevel = 0.5): Rgb =>
  map3((i) => Math.min(sq((ior - 1) / (ior + 1)) * specularColor[i]!, 1) * 2 * specularLevel);
export const dielectricLobe = (roughness: number, ior: number, specularColor: Rgb, specularLevel = 0.5): Lobe =>
  ({ roughness, f0: dielectricF0(ior, specularColor, specularLevel), f90: 2 * specularLevel });

export function lobeTimesCos(lobe: Lobe, n: V3, v: V3, l: V3): Rgb {
  const nl = dot(n, l); const nv = dot(n, v);
  if (nl <= 0 || nv <= 0) return [0, 0, 0];
  const a = Math.max(lobe.roughness * lobe.roughness, 1e-7);
  const h = unit(add(l, v)); const vh = Math.max(dot(v, h), 0);
  const e = lobeAlbedo(nv, a); const dv = ggxD(Math.max(dot(n, h), 0), a) * smithV(nl, nv, a);
  return map3((i) => dv * schlick(lobe.f0[i]!, lobe.f90, vh) * (1 + lobe.f0[i]! * (1 / e - 1)) * nl);
}

export type Radiance = (from: V3, dir: V3) => Rgb;
export function reflectedRadiance(p: V3, n: V3, v: V3, lobe: Lobe, incoming: Radiance, cells: number): Rgb {
  const a = Math.max(lobe.roughness * lobe.roughness, 1e-7);
  const nv = dot(n, v); const e = lobeAlbedo(nv, a);
  const sum: Rgb = [0, 0, 0];
  for (let i = 0; i < cells; i++) for (let j = 0; j < cells; j++) {
    const h = halfVectorAbout(n, (i + 0.5) / cells, (j + 0.5) / cells, a);
    const vh = dot(v, h); if (vh <= 0) continue;
    const l = sub(scale(h, 2 * vh), v); const nl = dot(n, l); if (nl <= 0) continue;
    const w = (4 * smithV(nl, nv, a) * nl * vh) / dot(n, h);
    const li = incoming(p, l);
    for (let c = 0; c < 3; c++) sum[c] = sum[c]! + w * schlick(lobe.f0[c]!, lobe.f90, vh) * li[c]!;
  }
  return map3((c) => (sum[c]! / (cells * cells)) * (1 + lobe.f0[c]! * (1 / e - 1)));
}

function filmSensitivity(opd: number, shift: Rgb): Rgb {
  const phase = 2 * Math.PI * opd * 1e-9;
  const val = [5.4856e-13, 4.4201e-13, 5.2481e-13]; const pos = [1.681e6, 1.7953e6, 2.2084e6]; const vr = [4.3278e9, 9.3046e9, 6.6121e9];
  const xyz = map3((i) => val[i]! * Math.sqrt(2 * Math.PI * vr[i]!) * Math.cos(pos[i]! * phase + shift[i]!) * Math.exp(-sq(phase) * vr[i]!));
  xyz[0] += 9.747e-14 * Math.sqrt(2 * Math.PI * 4.5282e9) * Math.cos(2.2399e6 * phase + shift[0]) * Math.exp(-4.5282e9 * sq(phase));
  const [x, y, z] = map3((i) => xyz[i]! / 1.0685e-7);
  return [3.2404542 * x - 1.5371385 * y - 0.4985314 * z, -0.969266 * x + 1.8760108 * y + 0.041556 * z, 0.0556434 * x - 0.2040259 * y + 1.0572252 * z];
}
export function thinFilmFresnel(outsideIor: number, filmIor: number, cos1: number, thicknessNm: number, baseF0: Rgb): Rgb {
  const s = Math.min(Math.max(thicknessNm / 0.03, 0), 1);
  const eta2 = outsideIor + (filmIor - outsideIor) * (s * s * (3 - 2 * s));
  const cos2Sq = 1 - sq(outsideIor / eta2) * (1 - sq(cos1));
  if (cos2Sq < 0) return [1, 1, 1];
  const cos2 = Math.sqrt(cos2Sq);
  const r12 = schlick(sq((eta2 - outsideIor) / (eta2 + outsideIor)), 1, cos1); const t121 = 1 - r12;
  const phi12 = eta2 < outsideIor ? Math.PI : 0; const phi21 = Math.PI - phi12;
  const baseIor = map3((i) => { const r = Math.sqrt(Math.min(Math.max(baseF0[i]!, 0), 0.9999)); return (1 + r) / (1 - r); });
  const r23 = map3((i) => schlick(sq((baseIor[i]! - eta2) / (baseIor[i]! + eta2)), 1, cos2));
  const phi = map3((i) => phi21 + (baseIor[i]! < eta2 ? Math.PI : 0));
  const opd = 2 * eta2 * thicknessNm * cos2;
  const r123 = map3((i) => Math.min(Math.max(r12 * r23[i]!, 1e-5), 0.9999));
  const rs = map3((i) => (sq(t121) * r23[i]!) / (1 - r123[i]!));
  const out = map3((i) => r12 + rs[i]!);
  let cm = map3((i) => rs[i]! - t121);
  for (let m = 1; m <= 2; m++) {
    cm = map3((i) => cm[i]! * Math.sqrt(r123[i]!));
    const sm = filmSensitivity(m * opd, map3((i) => m * phi[i]!));
    for (let i = 0; i < 3; i++) out[i] = out[i]! + cm[i]! * 2 * sm[i]!;
  }
  return map3((i) => Math.max(out[i]!, 0));
}

export interface Film { roughness: number; ior: number; filmIor: number; thicknessNm: number }
export function filmLobeTimesCos(film: Film, n: V3, v: V3, l: V3, withFilm = true): Rgb {
  const nl = dot(n, l); const nv = dot(n, v);
  if (nl <= 0 || nv <= 0) return [0, 0, 0];
  const a = Math.max(film.roughness * film.roughness, 1e-7);
  const h = unit(add(l, v)); const vh = Math.max(dot(v, h), 0);
  const base = dielectricF0(film.ior, [1, 1, 1]);
  const f = withFilm ? thinFilmFresnel(1, film.filmIor, vh, film.thicknessNm, base) : map3((i) => schlick(base[i]!, 1, vh));
  const e = lobeAlbedo(nv, a); const dv = ggxD(Math.max(dot(n, h), 0), a) * smithV(nl, nv, a);
  return map3((i) => dv * f[i]! * (1 + f[i]! * (1 / e - 1)) * nl);
}

export interface Lambert extends Box { rho: number }
export function oneBounceIrradiance(p: V3, surfaces: readonly Lambert[], lamp: PointLight, cells: number): number {
  const solids: Box[] = surfaces.map((s) => ({ centre: s.centre, size: s.size }));
  let sum = 0;
  for (let i = 0; i < cells; i++) for (let j = 0; j < cells; j++) {
    const [dx, dy] = concentric((i + 0.5) / cells, (j + 0.5) / cells);
    const d: V3 = [dx, dy, Math.sqrt(Math.max(0, 1 - dx * dx - dy * dy))];
    let best: Hit | null = null; let rho = 0;
    for (const s of surfaces) { const h = hitBox(p, d, s); if (h && (!best || h.t < best.t)) { best = h; rho = s.rho; } }
    if (!best) continue;
    const x = add(p, scale(d, best.t));
    const toLamp = sub(lamp.pos, x); const cos = dot(best.normal, unit(toLamp));
    if (cos <= 0) continue;
    if (segmentBlocked(add(x, scale(best.normal, 1e-6)), lamp.pos, solids)) continue;
    sum += (rho / Math.PI) * pointIlluminance(lamp, x) * cos;
  }
  return (Math.PI * sum) / (cells * cells);
}
function concentric(u: number, v: number): [number, number] {
  const x = 2 * u - 1; const y = 2 * v - 1;
  if (x === 0 && y === 0) return [0, 0];
  if (Math.abs(x) > Math.abs(y)) { const phi = (Math.PI / 4) * (y / x); return [x * Math.cos(phi), x * Math.sin(phi)]; }
  const phi = Math.PI / 2 - (Math.PI / 4) * (x / y);
  return [y * Math.cos(phi), y * Math.sin(phi)];
}

export interface OrthoCam { position: V3; target: V3; width: number; size: [number, number] }
function basisOf(cam: OrthoCam): { f: V3; r: V3; u: V3; k: number } {
  const f = unit(sub(cam.target, cam.position));
  const side: V3 = [f[1] * 0 - f[2] * 1, f[2] * 0 - f[0] * 0, f[0] * 1 - f[1] * 0];
  const r = length(side) > 1e-9 ? unit(side) : [1, 0, 0] as V3;
  const u: V3 = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  return { f, r, u, k: cam.size[0] / cam.width };
}
export function pixelOf(cam: OrthoCam, p: V3): [number, number] {
  const { r, u, k } = basisOf(cam); const d = sub(p, cam.position);
  return [cam.size[0] / 2 + dot(d, r) * k - 0.5, cam.size[1] / 2 - dot(d, u) * k - 0.5];
}
export function floorPointOf(cam: OrthoCam, px: number, py: number): V3 {
  const { f, r, u, k } = basisOf(cam);
  const o = add(add(cam.position, scale(r, (px + 0.5 - cam.size[0] / 2) / k)), scale(u, (cam.size[1] / 2 - py - 0.5) / k));
  return add(o, scale(f, -o[2] / f[2]));
}
export const towardCamera = (cam: OrthoCam): V3 => scale(basisOf(cam).f, -1);
