export type V3 = [number, number, number];
export type Size = [number, number];

const rad = (degrees: number): number => (degrees * Math.PI) / 180;
export const deg = (radians: number): number => (radians * 180) / Math.PI;
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => scale(a, 1 / Math.hypot(...a));

export const EYE_DISTANCE = 6;
export const FOV = 20;
const focal = (size: Size): number => Math.max(...size) / 2 / Math.tan(rad(FOV) / 2);
function rayThrough(size: Size, x: number, y: number): V3 {
  return unit([(x + 0.5 - size[0] / 2) / focal(size), -(y + 0.5 - size[1] / 2) / focal(size), -1]);
}
export interface Seen { normal: V3; toEye: V3 }
export function unitBallAt(size: Size, x: number, y: number): Seen | null {
  const ray = rayThrough(size, x, y);
  const along = EYE_DISTANCE * -ray[2]; const inside = along * along - (EYE_DISTANCE * EYE_DISTANCE - 1);
  if (inside < 0) return null;
  return { normal: add([0, 0, EYE_DISTANCE], scale(ray, along - Math.sqrt(inside))), toEye: scale(ray, -1) };
}
function pixelShowing(size: Size, point: V3): [number, number] {
  const depth = EYE_DISTANCE - point[2];
  return [Math.floor(size[0] / 2 + (focal(size) * point[0]) / depth), Math.floor(size[1] / 2 - (focal(size) * point[1]) / depth)];
}

export const towardSunPitched = (pitch: number): V3 => [0, -Math.sin(rad(pitch)), Math.cos(rad(pitch))];

export interface AnglePair { x: number; y: number; cosView: number; cosLight: number }
const TILTS_FROM_HALFWAY = [20, 28, 36, 44];
const TURNS_FROM_SUN = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => (180 * k) / 7);
export function anglePairs(size: Size, toSun: V3): AnglePair[] {
  const halfway = unit(add(toSun, [0, 0, 1]));
  const sunward = unit(add(toSun, scale(halfway, -dot(toSun, halfway)))); const sideways = cross(halfway, sunward);
  return TILTS_FROM_HALFWAY.flatMap((tilt) => TURNS_FROM_SUN.map((turn) => {
    const tangent = add(scale(sunward, Math.cos(rad(turn))), scale(sideways, Math.sin(rad(turn))));
    const [x, y] = pixelShowing(size, add(scale(halfway, Math.cos(rad(tilt))), scale(tangent, Math.sin(rad(tilt)))));
    const seen = unitBallAt(size, x, y);
    if (!seen) throw Error(`pixel (${x}, ${y}) misses the ball`);
    return { x, y, cosView: dot(seen.normal, seen.toEye), cosLight: dot(seen.normal, toSun) };
  }));
}

export interface Medium { ior: number; thickness: number; absorption: number }
export function lightPassed(medium: Medium, pair: AnglePair): number {
  const bent = (cos: number): number => Math.sqrt(1 - (1 - cos * cos) / (medium.ior * medium.ior));
  const path = medium.thickness * (1 / bent(pair.cosView) + 1 / bent(pair.cosLight));
  return Math.exp(-medium.absorption * path);
}
