export type V3 = [number, number, number];
export type Size = [number, number];
export type Pixel = [number, number];
type M3 = [V3, V3, V3];

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const times = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const sub = (a: V3, b: V3): V3 => add(a, times(b, -1));
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const unit = (a: V3): V3 => times(a, 1 / Math.hypot(...a));
export const degrees = (radians: number): number => (radians * 180) / Math.PI;
export const radians = (deg: number): number => (deg * Math.PI) / 180;

export interface Cam { position: V3; pitch: number; fov: number }
export interface Box { size: V3; at: V3 }

const axesOf = (pitch: number): M3 => {
  const [c, s] = [Math.cos(radians(pitch)), Math.sin(radians(pitch))];
  return [[1, 0, 0], [0, c, s], [0, -s, c]];
};
const fromFrame = (axes: M3, v: V3): V3 => add(add(times(axes[0], v[0]), times(axes[1], v[1])), times(axes[2], v[2]));
const intoFrame = (axes: M3, v: V3): V3 => [dot(axes[0], v), dot(axes[1], v), dot(axes[2], v)];
export const inWorld = (cam: Cam, at: V3): V3 => add(cam.position, fromFrame(axesOf(cam.pitch), at));
export const targetOf = (cam: Cam): V3 => inWorld(cam, [0, 0, -1]);

function rayThrough(cam: Cam, [w, h]: Size, x: number, y: number, fov = cam.fov): V3 {
  const focal = Math.max(w, h) / 2 / Math.tan(radians(fov) / 2);
  return unit(fromFrame(axesOf(cam.pitch), [(x + 0.5 - w / 2) / focal, (h / 2 - y - 0.5) / focal, -1]));
}
export function meets(cam: Cam, box: Box, from: V3, along: V3, grown = 0): number {
  const axes = axesOf(cam.pitch); const start = sub(intoFrame(axes, sub(from, cam.position)), box.at); const ray = intoFrame(axes, along);
  let [near, far] = [0, Infinity];
  for (const k of [0, 1, 2] as const) {
    const half = box.size[k] / 2 + grown;
    if (Math.abs(ray[k]) < 1e-12) { if (Math.abs(start[k]) > half) return Infinity; continue; }
    const [a, b] = [(-half - start[k]) / ray[k], (half - start[k]) / ray[k]];
    near = Math.max(near, Math.min(a, b)); far = Math.min(far, Math.max(a, b));
  }
  return near <= far ? near : Infinity;
}
export const depthAt = (cam: Cam, box: Box, size: Size, x: number, y: number, fov = cam.fov): number => {
  const ray = rayThrough(cam, size, x, y, fov);
  return meets(cam, box, cam.position, ray) * -intoFrame(axesOf(cam.pitch), ray)[2];
};
function fromFloor(cam: Cam, size: Size, x: number, y: number): { point: V3; mirrored: V3 } | null {
  const ray = rayThrough(cam, size, x, y);
  return ray[1] >= 0 ? null : { point: add(cam.position, times(ray, -cam.position[1] / ray[1])), mirrored: [ray[0], -ray[1], ray[2]] };
}
export function shadowReaches(cam: Cam, box: Box, size: Size, towardSun: V3, x: number, y: number, grown: number): boolean {
  const floor = fromFloor(cam, size, x, y);
  return floor !== null && meets(cam, box, floor.point, towardSun, grown) < Infinity;
}
export function reflectionShows(cam: Cam, box: Box, size: Size, x: number, y: number, grown: number): boolean {
  const floor = fromFloor(cam, size, x, y);
  return floor !== null && meets(cam, box, floor.point, floor.mirrored, grown) < Infinity;
}
export function pixelsWhere([w, h]: Size, holds: (x: number, y: number) => boolean): Pixel[] {
  const out: Pixel[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (holds(x, y)) out.push([x, y]);
  return out;
}
