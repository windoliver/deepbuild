export type LonLat = [number, number];
export type Xy = [number, number];
export type V3 = [number, number, number];

export const R_KM = 6371.0088;
const DEG = Math.PI / 180;
const rad = (deg: number): number => deg * DEG;
const deg = (radians: number): number => radians / DEG;
const wrap180 = (d: number): number => ((((d + 180) % 360) + 360) % 360) - 180;

export const haversineKm = ([lon1, lat1]: LonLat, [lon2, lat2]: LonLat): number => {
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 2 * R_KM * Math.asin(Math.min(1, Math.sqrt(a)));
};
export const cellAreaKm2 = (lonSpan: number, south: number, north: number): number => R_KM ** 2 * rad(lonSpan) * (Math.sin(rad(north)) - Math.sin(rad(south)));

export function destination([lon, lat]: LonLat, bearing: number, arc: number): LonLat {
  const phi = Math.asin(Math.sin(rad(lat)) * Math.cos(rad(arc)) + Math.cos(rad(lat)) * Math.sin(rad(arc)) * Math.cos(rad(bearing)));
  const dLon = Math.atan2(Math.sin(rad(bearing)) * Math.sin(rad(arc)) * Math.cos(rad(lat)), Math.cos(rad(arc)) - Math.sin(rad(lat)) * Math.sin(phi));
  return [wrap180(lon + deg(dLon)), deg(phi)];
}
export const arcBetween = (a: LonLat, b: LonLat): number => deg(haversineKm(a, b) / R_KM);

export function greatCircleLat(a: LonLat, b: LonLat, lon: number): number {
  const s = Math.sin(rad(b[0] - a[0]));
  return deg(Math.atan((Math.tan(rad(a[1])) * Math.sin(rad(b[0] - lon)) + Math.tan(rad(b[1])) * Math.sin(rad(lon - a[0]))) / s));
}

export interface Albers { center: LonLat; parallels: [number, number]; scale: number; at: Xy }
export function albersInverse(p: Albers, [x, y]: Xy): LonLat {
  const [s1, s2] = p.parallels.map((v) => Math.sin(rad(v))) as [number, number];
  const n = (s1 + s2) / 2;
  const c = Math.cos(rad(p.parallels[0])) ** 2 + 2 * n * s1;
  const rho0 = Math.sqrt(c - 2 * n * Math.sin(rad(p.center[1]))) / n;
  const ex = (x - p.at[0]) / p.scale / R_KM;
  const ny = (p.at[1] - y) / p.scale / R_KM;
  const rho = Math.hypot(ex, rho0 - ny);
  return [p.center[0] + deg(Math.atan2(ex, rho0 - ny) / n), deg(Math.asin((c - (rho * n) ** 2) / (2 * n)))];
}

export function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const lonApart = (a: number, b: number): number => Math.abs(wrap180(a - b));

export function shoelace(points: Xy[]): number {
  const [x0, y0] = points[0]!;
  let twice = 0;
  for (let i = 1; i + 1 < points.length; i++) {
    const [ax, ay] = points[i]!;
    const [bx, by] = points[i + 1]!;
    twice += (ax - x0) * (by - y0) - (bx - x0) * (ay - y0);
  }
  return Math.abs(twice) / 2;
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const along = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): number => Math.hypot(...a);
export const triangleArea = (a: V3, b: V3, c: V3): number => norm(cross(sub(b, a), sub(c, a))) / 2;

const nearestOnEdge = (a: V3, b: V3): number => {
  const d = sub(b, a);
  const len2 = dot(d, d);
  return norm(along(a, b, len2 === 0 ? 0 : Math.min(1, Math.max(0, -dot(a, d) / len2))));
};
export function triangleDistanceFromOrigin(a: V3, b: V3, c: V3): number {
  const n = cross(sub(b, a), sub(c, a));
  const len = norm(n);
  const edges = Math.min(nearestOnEdge(a, b), nearestOnEdge(b, c), nearestOnEdge(c, a));
  if (len === 0) return edges;
  const k = dot(a, n) / (len * len);
  const foot: V3 = [n[0] * k, n[1] * k, n[2] * k];
  const inside = ([[a, b], [b, c], [c, a]] as [V3, V3][]).every(([p, q]) => dot(cross(sub(q, p), sub(foot, p)), n) >= 0);
  return inside ? norm(foot) : edges;
}
