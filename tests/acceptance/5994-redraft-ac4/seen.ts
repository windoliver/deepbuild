import { HALF, SETTLED_Y } from '../251/helpers.ts';
import { corners, rotMatrix } from '../1921/helpers.ts';
import type { V3 } from '../5994/helpers.ts';
import type { Image } from '../419/helpers.ts';
import { FPS, KNOCK_FRAME, SIZE, SPEED, type Camera } from './scene.ts';

export const JOINTS = ['hips', 'spine', 'chest', 'neck', 'head', ...['l', 'r'].flatMap((s) => ['upper_arm', 'forearm', 'hand', 'thigh', 'shin', 'foot'].map((b) => `${b}_${s}`))];
export interface Shown { frame: number; camera: Camera; car: { pos: V3; rot: number[] }; joints: Record<string, V3>; partAt: (x: number, y: number) => string | null; final: Image }
type Px = [number, number];

const CABIN_TOP = 0.66;
const RUN_UP = 18;
const REST = 15;
const TRUNK = ['head', 'chest', 'hips'];
const NOSE_REACH = 0.5;
const THROWN = 2;
const LYING = 0.4;
const STILL = 0.05;
const EDGE = 16;
const STANDING_PX = 200;
const LYING_PX = 100;
const CAR_PX = 300;
const JOINTS_SEEN = 9;
const PERSON_PX = 3000;
const CAR_PX_AREA = 20_000;
const STANDS_OUT = 15;

const less = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => a.map((v) => v / Math.hypot(...a)) as V3;
const apart = (a: V3, b: V3): number => Math.hypot(...less(a, b));

export function pixelOf(c: Camera, p: V3): Px {
  const ahead = unit(less(c.target, c.position));
  const right = unit(cross(ahead, [0, 1, 0]));
  const d = less(p, c.position);
  const depth = dot(d, ahead);
  if (depth <= 0) return [NaN, NaN];
  const focal = Math.max(...SIZE) / 2 / Math.tan((c.fov * Math.PI) / 360);
  return [SIZE[0] / 2 + (focal * dot(d, right)) / depth, SIZE[1] / 2 - (focal * dot(d, cross(right, ahead))) / depth];
}
const marginOf = (px: Px[]): number => { const m = Math.min(...px.flatMap(([x, y]) => [x, y, SIZE[0] - x, SIZE[1] - y])); return Number.isNaN(m) ? -Infinity : m; };
const spreadOf = (px: Px[]): number => Math.max(...px.flatMap((a) => px.map((b) => Math.hypot(a[0] - b[0], a[1] - b[1]))));
const jointsPx = (s: Shown): Px[] => JOINTS.map((j) => pixelOf(s.camera, s.joints[j]!));
const carPx = (s: Shown): Px[] => corners(
  [s.car.pos[0], s.car.pos[1] + (CABIN_TOP - SETTLED_Y) / 2, s.car.pos[2]], rotMatrix(s.car.rot, 'the car\'s turn'), [HALF[0], (CABIN_TOP + SETTLED_Y) / 2, HALF[2]],
).map((p) => pixelOf(s.camera, p));

export function storyFaults(shown: Shown[]): string[] {
  const out: string[] = [];
  const [first, last] = [shown[0]!, shown.at(-1)!];
  const before = shown.slice(0, KNOCK_FRAME);
  for (const s of before) {
    const tall = s.joints['head']![1] - Math.min(s.joints['foot_l']![1], s.joints['foot_r']![1]);
    if (tall < 1.4 || apart(s.joints['hips']!, first.joints['hips']!) > 0.005) out.push(`frame ${s.frame}: the person isn't standing still before the car reaches them`);
  }
  const speed = ((before.at(-1)!.car.pos[2] - first.car.pos[2]) * FPS) / (before.length - 1);
  if (!(Math.abs(speed - SPEED) <= 0.1)) out.push(`frames 0 to ${KNOCK_FRAME - 1}: the car comes at ${speed.toFixed(2)} m/s, not ${SPEED}`);
  const hit = shown.findIndex((s) => apart(s.joints['hips']!, first.joints['hips']!) > 0.02);
  if (hit < 0) return [...out, `frame ${last.frame}: the person still stands where they stood; nothing knocked them`];
  if (hit > KNOCK_FRAME + 3) out.push(`frame ${KNOCK_FRAME + 3}: the car is at the person and they haven't moved; they first move at frame ${hit}`);
  const met = shown[Math.max(0, hit - 1)]!;
  const gap = Math.min(...JOINTS.map((j) => met.joints[j]![2])) - (met.car.pos[2] + HALF[2]);
  if (gap > NOSE_REACH) out.push(`frame ${met.frame}: the person goes down with the car's nose still ${gap.toFixed(2)} m from them`);
  for (const j of TRUNK) if (last.joints[j]![1] > LYING) out.push(`frame ${last.frame}: the person isn't down: their ${j} is ${last.joints[j]![1].toFixed(2)} m above the road`);
  const thrown = last.joints['hips']![2] - first.joints['hips']![2];
  if (thrown < THROWN) out.push(`frame ${last.frame}: the person lies ${thrown.toFixed(2)} m along the road from where they stood, under ${THROWN}`);
  const resting = shown.at(-1 - REST)!;
  if (apart(resting.car.pos, last.car.pos) > STILL) out.push(`frames ${resting.frame} to ${last.frame}: the car is still moving, so what becomes of it isn't seen`);
  for (const j of TRUNK) if (apart(resting.joints[j]!, last.joints[j]!) > STILL) out.push(`frames ${resting.frame} to ${last.frame}: the person's ${j} is still moving, so what becomes of them isn't seen`);
  return out;
}

const lab = (im: Image, x: number, y: number): V3 => {
  const [r, g, b] = [0, 1, 2].map((c) => { const v = im.rgba[(y * im.width + x) * 4 + c]! / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }) as V3;
  const [X, Y, Z] = [(0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, 0.2126 * r + 0.7152 * g + 0.0722 * b, (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883].map((t) => (t > 216 / 24389 ? Math.cbrt(t) : (t * 24389) / 27 / 116 + 16 / 116)) as V3;
  return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)];
};
const isPerson = (part: string | null): boolean => part === 'hero';
const isCar = (part: string | null): boolean => part !== null && /^(car$|hub_|tyre_|rim_|spoke_)/.test(part);

export interface Seen { person: number; car: number; joints: number; standsOut: number }
export function seenIn(s: Shown): Seen {
  let [person, car] = [0, 0];
  const edges: number[] = [];
  for (let y = 0; y < SIZE[1]; y++) for (let x = 0; x < SIZE[0]; x++) {
    const part = s.partAt(x, y);
    if (isCar(part)) car++;
    if (!isPerson(part)) continue;
    person++;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const [inside, outside]: [Px, Px] = [[x - 2 * dx, y - 2 * dy], [x + 3 * dx, y + 3 * dy]];
      if (isPerson(s.partAt(x + dx, y + dy)) || !isPerson(s.partAt(...inside)) || s.partAt(...outside) === null || isPerson(s.partAt(...outside))) continue;
      edges.push(apart(lab(s.final, ...inside), lab(s.final, ...outside)));
    }
  }
  edges.sort((a, b) => a - b);
  const joints = jointsPx(s).filter(([x, y]) => isPerson(s.partAt(Math.floor(x), Math.floor(y)))).length;
  return { person, car, joints, standsOut: edges[Math.floor(edges.length / 2)] ?? 0 };
}

export function pictureFaults(shown: Shown[]): { faults: string[]; least: Record<string, number> } {
  const faults: string[] = [];
  const least: Record<string, number> = {};
  const hold = (frame: number, what: string, got: number, atLeast: number): void => {
    least[what] = Math.min(least[what] ?? Infinity, got);
    if (!(got >= atLeast)) faults.push(`frame ${frame}: ${what}: ${got.toFixed(1)}, under ${atLeast}`);
  };
  shown.forEach((s, k) => {
    const seen = seenIn(s);
    hold(s.frame, 'the person\'s joints lie this many px inside the frame', marginOf(jointsPx(s)), EDGE);
    if (k < KNOCK_FRAME) hold(s.frame, 'the standing person is this many px tall', spreadOf(jointsPx(s)), STANDING_PX);
    if (k >= shown.length - REST) hold(s.frame, 'the person at rest is this many px long', spreadOf(jointsPx(s)), LYING_PX);
    hold(s.frame, 'px of the person show', seen.person, PERSON_PX);
    hold(s.frame, `of the person's ${JOINTS.length} joints that nothing hides`, seen.joints, JOINTS_SEEN);
    hold(s.frame, 'the person\'s outline differs from what is behind it by this median (CIELAB)', seen.standsOut, STANDS_OUT);
    if (k < KNOCK_FRAME - RUN_UP) return;
    hold(s.frame, 'the car lies this many px inside the frame', marginOf(carPx(s)), EDGE);
    hold(s.frame, 'the car is this many px long', spreadOf(carPx(s)), CAR_PX);
    hold(s.frame, 'px of the car show', seen.car, CAR_PX_AREA);
  });
  return { faults, least };
}
