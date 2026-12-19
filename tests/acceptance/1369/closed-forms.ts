export type Xy = [number, number];
export type LonLat = [number, number];

export const R_KM = 6371.0088;
const DEG = Math.PI / 180;
export const rad = (deg: number): number => deg * DEG;
export const deg = (radians: number): number => radians / DEG;

export const FRAME: Xy = [1920, 1080];
export const HEIGHT_M = 1000;
export const VERTICAL_FOV = 60;
export const WIDER_FOV = deg(2 * Math.atan((FRAME[0] / FRAME[1]) * Math.tan(rad(VERTICAL_FOV / 2))));
export const FOCAL_PX = FRAME[1] / 2 / Math.tan(rad(VERTICAL_FOV / 2));

export const mercatorY = (lat: number): number => R_KM * Math.log(Math.tan(Math.PI / 4 + rad(lat) / 2));

export const nadirGroundPerPx = (height: number): number => (2 * height * Math.tan(rad(VERTICAL_FOV / 2))) / FRAME[1];
export const nadirBarPx = (metres: number): number => metres / nadirGroundPerPx(HEIGHT_M);

export const tiltedRatio = (tilt: number): number => Math.cos(rad(tilt - VERTICAL_FOV / 2)) / Math.cos(rad(tilt + VERTICAL_FOV / 2));
export const centreGroundBarPx = (metres: number, tilt: number): number => (metres * FOCAL_PX) / (HEIGHT_M / Math.cos(rad(tilt)));

export function footprintCorners(tilt: number): Xy[] {
  const across = (FRAME[0] / FRAME[1]) * Math.tan(rad(VERTICAL_FOV / 2));
  const up = Math.tan(rad(VERTICAL_FOV / 2));
  const forward = [Math.sin(rad(tilt)), -Math.cos(rad(tilt))] as const;
  const screenUp = [Math.cos(rad(tilt)), Math.sin(rad(tilt))] as const;
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([sx, sy]) => {
    const north = forward[0] + sy * up * screenUp[0];
    const down = forward[1] + sy * up * screenUp[1];
    const reach = HEIGHT_M / -down;
    return [sx * across * reach, north * reach] as Xy;
  });
}

export interface Albers { center: LonLat; parallels: [number, number] }
export const albersN = (p: Albers): number => (Math.sin(rad(p.parallels[0])) + Math.sin(rad(p.parallels[1]))) / 2;
export function albersKm(p: Albers, [lon, lat]: LonLat): Xy {
  const n = albersN(p);
  const c = Math.cos(rad(p.parallels[0])) ** 2 + 2 * n * Math.sin(rad(p.parallels[0]));
  const rho = (phi: number): number => (R_KM * Math.sqrt(c - 2 * n * Math.sin(rad(phi)))) / n;
  const theta = n * rad(lon - p.center[0]);
  return [rho(lat) * Math.sin(theta), rho(p.center[1]) - rho(lat) * Math.cos(theta)];
}
export function albersParallel(p: Albers, lat: number, scale: number, at: Xy): { centre: Xy; radius: number } {
  const n = albersN(p);
  const c = Math.cos(rad(p.parallels[0])) ** 2 + 2 * n * Math.sin(rad(p.parallels[0]));
  const rho = (phi: number): number => (R_KM * Math.sqrt(c - 2 * n * Math.sin(rad(phi)))) / n;
  return { centre: [at[0], at[1] - scale * rho(p.center[1])], radius: scale * rho(lat) };
}
export const trueNorthLean = (p: Albers, lon: number): number => -deg(albersN(p) * rad(lon - p.center[0]));

export const niceKm = (km: number): boolean => {
  const k = Math.floor(Math.log10(km) + 1e-9);
  const m = km / 10 ** k;
  return [1, 2, 5].some((v) => Math.abs(m - v) < 1e-9);
};

export function distanceToSegment(p: Xy, a: Xy, b: Xy): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
