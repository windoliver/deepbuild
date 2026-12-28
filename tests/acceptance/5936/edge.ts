export type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
const rad = (d: number): number => (d * Math.PI) / 180;

export function lightTravel(rot: V3): V3 {
  const a = rad(rot[0]); const b = rad(rot[1]);
  return unit([-Math.sin(b) * Math.cos(a), Math.sin(a), -Math.cos(b) * Math.cos(a)]);
}
export function orbitEye(target: V3, azimuth: number, elevation: number, distance: number): V3 {
  const az = rad(azimuth); const el = rad(elevation);
  return add(target, scale([Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)], distance));
}

export interface View { eye: V3; target: V3; fov: number; size: [number, number] }
interface Pinhole { ray: (u: number, v: number) => V3; project: (p: V3) => [number, number] }
function pinhole(view: View): Pinhole {
  const [w, h] = view.size;
  const f = unit(sub(view.target, view.eye));
  const r = unit(cross(f, [0, 1, 0]));
  const up = cross(r, f);
  const focal = Math.max(w, h) / 2 / Math.tan(rad(view.fov) / 2);
  return {
    ray: (u, v) => unit(add(add(f, scale(r, (u - w / 2) / focal)), scale(up, -(v - h / 2) / focal))),
    project: (p) => { const d = sub(p, view.eye); const z = dot(d, f); return [w / 2 + (focal * dot(d, r)) / z, h / 2 - (focal * dot(d, up)) / z]; },
  };
}

export type Tri = [V3, V3, V3];
export interface Box { min: V3; max: V3; name: string }

function hitsTri(o: V3, d: V3, tmax: number, [a, b, c]: Tri): boolean {
  const e1 = sub(b, a); const e2 = sub(c, a);
  const q = cross(d, e2);
  const det = dot(e1, q);
  if (Math.abs(det) < 1e-14) return false;
  const inv = 1 / det;
  const s = sub(o, a);
  const u = dot(s, q) * inv;
  if (u < 0 || u > 1) return false;
  const rr = cross(s, e1);
  const v = dot(d, rr) * inv;
  if (v < 0 || u + v > 1) return false;
  const t = dot(e2, rr) * inv;
  return t > 1e-9 && t < tmax;
}
function hitsBox(o: V3, d: V3, tmax: number, b: Box): boolean {
  let t0 = 0; let t1 = tmax;
  for (let k = 0; k < 3; k++) {
    if (Math.abs(d[k]!) < 1e-15) { if (o[k]! < b.min[k]! || o[k]! > b.max[k]!) return false; continue; }
    let a = (b.min[k]! - o[k]!) / d[k]!; let c = (b.max[k]! - o[k]!) / d[k]!;
    if (a > c) { const s = a; a = c; c = s; }
    if (a > t0) t0 = a; if (c < t1) t1 = c;
    if (t0 > t1) return false;
  }
  return true;
}
interface Receiver { y: number; holds: (x: number, z: number) => boolean }
export interface ShadowScene { receiver: Receiver; casters: Tri[]; boxes: Box[]; footprint: V3[] }

const NONE = 0; export const LIT = 1; export const SHADOWED = 2; export const UNKNOWN = 3;
interface Sample { state: number; visible: boolean }

function sampler(scene: ShadowScene, view: View, toSun: V3): (u: number, v: number) => Sample {
  const cam = pinhole(view);
  const blocked = (o: V3, d: V3, tmax: number): boolean => scene.boxes.some((b) => hitsBox(o, d, tmax, b));
  const cast = (o: V3, d: V3, tmax: number): boolean => scene.casters.some((t) => hitsTri(o, d, tmax, t));
  return (u, v) => {
    const d = cam.ray(u, v);
    if (d[1] >= 0) return { state: NONE, visible: false };
    const t = (scene.receiver.y - view.eye[1]) / d[1];
    const p = add(view.eye, scale(d, t));
    if (!scene.receiver.holds(p[0], p[2])) return { state: NONE, visible: false };
    if (blocked(view.eye, d, t)) return { state: UNKNOWN, visible: false };
    const visible = !cast(view.eye, d, t * (1 - 1e-9));
    const q: V3 = [p[0], p[1] + 1e-4, p[2]];
    if (cast(q, toSun, Infinity)) return { state: SHADOWED, visible };
    if (blocked(q, toSun, Infinity)) return { state: UNKNOWN, visible };
    return { state: LIT, visible };
  };
}

const GRID = 4;
const NEAR_PX = 16;
const TOLERANCE_PX = 1;
const DRAWN_LIT = 0.75;
const DRAWN_SHADOWED = 0.25;

export interface CpuEdge {
  x0: number; y0: number; x1: number; y1: number;
  points: [number, number][];
  centre: Sample[]; whole: Uint8Array; distance: Float64Array;
}
export function cpuEdge(scene: ShadowScene, view: View, toSun: V3, pad = 24): CpuEdge {
  const cam = pinhole(view);
  const [w, h] = view.size;
  const projected = scene.footprint.map((p) => cam.project(p));
  const x0 = Math.max(0, Math.floor(Math.min(...projected.map((p) => p[0])) - pad));
  const x1 = Math.min(w, Math.ceil(Math.max(...projected.map((p) => p[0])) + pad));
  const y0 = Math.max(0, Math.floor(Math.min(...projected.map((p) => p[1])) - pad));
  const y1 = Math.min(h, Math.ceil(Math.max(...projected.map((p) => p[1])) + pad));
  const see = sampler(scene, view, toSun);
  const gw = (x1 - x0) * GRID; const gh = (y1 - y0) * GRID;
  const grid = new Uint8Array(gw * gh);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) grid[j * gw + i] = see(x0 + (i + 0.5) / GRID, y0 + (j + 0.5) / GRID).state;
  const points: [number, number][] = [];
  const opposite = (a: number, b: number): boolean => (a === LIT && b === SHADOWED) || (a === SHADOWED && b === LIT);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    const s = grid[j * gw + i]!;
    if (i + 1 < gw && opposite(s, grid[j * gw + i + 1]!)) points.push([x0 + (i + 1) / GRID, y0 + (j + 0.5) / GRID]);
    if (j + 1 < gh && opposite(s, grid[(j + 1) * gw + i]!)) points.push([x0 + (i + 0.5) / GRID, y0 + (j + 1) / GRID]);
  }
  const cells = new Map<string, [number, number][]>();
  const cellOf = (x: number, y: number): string => `${Math.floor(x / NEAR_PX)},${Math.floor(y / NEAR_PX)}`;
  for (const p of points) { const k = cellOf(p[0], p[1]); const list = cells.get(k); if (list) list.push(p); else cells.set(k, [p]); }
  const nearest = (x: number, y: number): number => {
    let best = Infinity;
    const cx = Math.floor(x / NEAR_PX); const cy = Math.floor(y / NEAR_PX);
    for (let a = cx - 1; a <= cx + 1; a++) for (let b = cy - 1; b <= cy + 1; b++) for (const p of cells.get(`${a},${b}`) ?? []) best = Math.min(best, Math.hypot(p[0] - x, p[1] - y));
    return best;
  };
  const centre: Sample[] = new Array(w * h).fill({ state: NONE, visible: false });
  const whole = new Uint8Array(w * h);
  const distance = new Float64Array(w * h).fill(Infinity);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = y * w + x;
    const c = see(x + 0.5, y + 0.5);
    centre[i] = c;
    if (!c.visible || (c.state !== LIT && c.state !== SHADOWED)) continue;
    const corners = [see(x, y), see(x + 1, y), see(x, y + 1), see(x + 1, y + 1)];
    if (corners.every((s) => s.visible && (s.state === LIT || s.state === SHADOWED))) whole[i] = 1;
    distance[i] = nearest(x + 0.5, y + 0.5);
  }
  return { x0, y0, x1, y1, points, centre, whole, distance };
}

const luminance = (rgb: Float32Array, i: number): number => 0.2126 * rgb[i * 3]! + 0.7152 * rgb[i * 3 + 1]! + 0.0722 * rgb[i * 3 + 2]!;

interface Offence { x: number; y: number; distance: number; cpu: number; lit: number }
export interface EdgeReading {
  judged: number; inside: number; outside: number; band: number; unlit: number;
  cpuShadowed: number; drawnInShadow: number; edgeRows: number; offences: Offence[]; worstByRow: Offence[];
}
export function readEdge(edge: CpuEdge, size: [number, number], casting: Float32Array, noShadow: Float32Array, sunOff: Float32Array): EdgeReading {
  const [w] = size;
  const sunOf = (i: number): number => luminance(noShadow, i) - luminance(sunOff, i);
  const litOf = (i: number): number => (luminance(casting, i) - luminance(sunOff, i)) / sunOf(i);
  const near: number[] = [];
  for (let y = edge.y0; y < edge.y1; y++) for (let x = edge.x0; x < edge.x1; x++) if (edge.distance[y * w + x]! <= NEAR_PX) near.push(y * w + x);
  const suns = near.map(sunOf).sort((a, b) => a - b);
  const median = suns.length ? suns[Math.floor(suns.length / 2)]! : 0;
  const sunlit = (i: number): boolean => sunOf(i) > 0.25 * median;
  let judged = 0; let inside = 0; let outside = 0; let band = 0; let unlit = 0; let cpuShadowed = 0; let drawnInShadow = 0;
  const rows = new Set<number>();
  const offences: Offence[] = [];
  for (const i of near) {
    const cpu = edge.centre[i]!.state;
    if (cpu === SHADOWED && edge.centre[i]!.visible && sunlit(i)) { cpuShadowed++; if (litOf(i) < 0.5) drawnInShadow++; }
    if (!edge.whole[i]) continue;
    if (!sunlit(i)) { unlit++; continue; }
    judged++;
    const x = i % w; const y = Math.floor(i / w);
    const d = edge.distance[i]!;
    rows.add(y);
    if (d <= TOLERANCE_PX) { band++; continue; }
    if (cpu === SHADOWED) inside++; else outside++;
    const lit = litOf(i);
    if (cpu === SHADOWED ? lit > DRAWN_SHADOWED : lit < DRAWN_LIT) offences.push({ x, y, distance: d, cpu, lit });
  }
  const worst = new Map<number, Offence>();
  for (const o of offences) { const held = worst.get(o.y); if (!held || o.distance > held.distance) worst.set(o.y, o); }
  const worstByRow = [...worst.values()].sort((a, b) => b.distance - a.distance);
  return { judged, inside, outside, band, unlit, cpuShadowed, drawnInShadow, edgeRows: rows.size, offences, worstByRow };
}

export function describeOffence(o: Offence): string {
  const said = o.cpu === SHADOWED ? 'shadowed' : 'lit';
  const drawn = o.lit <= DRAWN_SHADOWED ? 'shadowed' : o.lit >= DRAWN_LIT ? 'lit' : 'partly shadowed';
  return `row ${o.y}: the pixel at x = ${o.x} is drawn ${drawn} (lit fraction ${o.lit.toFixed(2)}) where the CPU rays call it ${said}, ${o.distance.toFixed(2)} px from the edge they give`;
}
