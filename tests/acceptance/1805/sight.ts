export type V3 = [number, number, number];
export type Quat = [number, number, number, number];
export interface Box { id: string; half: V3; pos: V3; rot: Quat }
export interface Sight { radius: number; lose: number; halfAngle: number }

export const SIGHT: Sight = { radius: 10, lose: 12, halfAngle: 45 };
export const NEAR = 1e-3;

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dist = (a: V3, b: V3): number => Math.hypot(...sub(a, b));

export function quatZ(deg: number): Quat {
  const h = (deg * Math.PI) / 360;
  return [0, 0, Math.sin(h), Math.cos(h)];
}

function unrotate(q: Quat, v: V3): V3 {
  const u: V3 = [-q[0], -q[1], -q[2]];
  const t = cross(u, v).map((c) => 2 * c) as V3;
  const ut = cross(u, t);
  return [v[0] + q[3] * t[0] + ut[0], v[1] + q[3] * t[1] + ut[1], v[2] + q[3] * t[2] + ut[2]];
}

export function segmentMeets(b: Box, from: V3, to: V3, grow = 0): boolean {
  const a = unrotate(b.rot, sub(from, b.pos));
  const e = unrotate(b.rot, sub(to, b.pos));
  let t0 = 0, t1 = 1;
  for (let i = 0; i < 3; i++) {
    const h = b.half[i]! + grow;
    const d = e[i]! - a[i]!;
    if (Math.abs(d) < 1e-15) { if (a[i]! < -h || a[i]! > h) return false; continue; }
    let lo = (-h - a[i]!) / d, hi = (h - a[i]!) / d;
    if (lo > hi) [lo, hi] = [hi, lo];
    t0 = Math.max(t0, lo); t1 = Math.min(t1, hi);
    if (t0 > t1) return false;
  }
  return true;
}

export const blocked = (boxes: Box[], from: V3, to: V3): boolean => boxes.some((b) => segmentMeets(b, from, to));
export const nearAnEdge = (boxes: Box[], from: V3, to: V3): boolean =>
  boxes.some((b) => segmentMeets(b, from, to, NEAR) !== segmentMeets(b, from, to, -NEAR));

export function inCone(eye: V3, facing: V3, target: V3, halfAngle: number): boolean {
  const d = sub(target, eye);
  const n = Math.hypot(...d);
  if (n === 0) return true;
  return dot(d, facing) / (n * Math.hypot(...facing)) >= Math.cos((halfAngle * Math.PI) / 180);
}

export interface Frame { eye: V3; facing: V3; target: V3 }
export function seenSteps(frames: Frame[], boxes: Box[], s: Sight = SIGHT): boolean[] {
  const seen: boolean[] = [false];
  for (let k = 0; k < frames.length - 1; k++) {
    const f = frames[k]!;
    const d = dist(f.eye, f.target);
    const reach = seen[k] ? s.lose : s.radius;
    seen.push(d <= reach && inCone(f.eye, f.facing, f.target, s.halfAngle) && !blocked(boxes, f.eye, f.target));
  }
  return seen;
}

export function shapesBytes(boxes: Box[]): Buffer {
  const b = Buffer.alloc(44 + 76 * boxes.length);
  b.write('SHPS', 0, 'latin1');
  b.writeUInt32LE(1, 4);
  b.writeUInt32LE(boxes.length, 40);
  boxes.forEach((x, i) => {
    const at = 44 + 76 * i;
    b.write(x.id, at, 'utf8');
    b.writeUInt32LE(0, at + 32);
    x.pos.forEach((v, j) => b.writeFloatLE(v, at + 36 + 4 * j));
    x.rot.forEach((v, j) => b.writeFloatLE(v, at + 48 + 4 * j));
    x.half.forEach((v, j) => b.writeFloatLE(v, at + 64 + 4 * j));
  });
  return b;
}

export const WALL: Box = { id: 'wall', half: [0.1, 1.5, 2.0], pos: [4.1, 1.5, 0], rot: [0, 0, 0, 1] };
