import { HALF } from '../251/helpers.ts';
import { JOINTS } from '../526-redraft-ac15/body.ts';
import { HERO, arr, num, obj, type JsonObject, type JsonValue, type V3 } from '../5994/helpers.ts';
import { BRAKE_FRAME, CAMERA, FPS, SIZE, SPEED } from './scene.ts';

const CROWN = 'crown';
const CROWN_OVER_HEAD = 0.165;
const JOINT_NAMES = JOINTS.map((j) => j.name);
const bonePath = (joint: string): string => `items/${HERO}#${joint}/world`;
const CAR_POS = 'items/car/at/pos';
const CAR_ROT = 'items/car/at/rot';
export const PATHS = [CAR_POS, CAR_ROT, ...JOINT_NAMES.map(bonePath)];

export interface Seen { frame: number; person: Map<string, V3>; car: { pos: V3; rot: V3 } }
const triple = (v: JsonValue | undefined, what: string): V3 => {
  const a = arr(v, what);
  return [0, 1, 2].map((c) => num(a[c], `${what}[${c}]`)) as V3;
};
export function seenIn(frame: JsonObject): Seen {
  const n = num(frame['frame'], 'a frame\'s number');
  const values = obj(frame['values'], `frame ${n}'s values`);
  const person = new Map<string, V3>();
  for (const joint of JOINT_NAMES) {
    const m = arr(values[bonePath(joint)], `frame ${n}: ${bonePath(joint)}`).map((x, i) => num(x, `frame ${n}: ${bonePath(joint)}[${i}]`));
    person.set(joint, [m[12]!, m[13]!, m[14]!]);
    if (joint === 'head') person.set(CROWN, [0, 1, 2].map((c) => m[12 + c]! + m[4 + c]! * CROWN_OVER_HEAD) as V3);
  }
  return { frame: n, person, car: { pos: triple(values[CAR_POS], `frame ${n}: ${CAR_POS}`), rot: triple(values[CAR_ROT], `frame ${n}: ${CAR_ROT}`) } };
}

const less = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => a.map((v) => v / Math.hypot(...a)) as V3;
const apart = (a: V3, b: V3): number => Math.hypot(...less(a, b));

type Lens = typeof CAMERA;
type Pixel = [number, number];
function onPicture(lens: Lens, p: V3): Pixel | null {
  const ahead = unit(less(lens.target, lens.position));
  const right = unit(cross(ahead, [0, 1, 0]));
  const from = less(p, lens.position);
  const depth = dot(from, ahead);
  if (depth < lens.near) return null;
  const scale = SIZE[0] / 2 / Math.tan((lens.fov * Math.PI) / 360) / depth;
  return [SIZE[0] / 2 + dot(from, right) * scale, SIZE[1] / 2 - dot(from, cross(right, ahead)) * scale];
}
const inside = (at: Pixel | null, margin: number): boolean => at !== null && at[0] >= margin && at[0] <= SIZE[0] - margin && at[1] >= margin && at[1] <= SIZE[1] - margin;

function turned(rot: V3, v: V3): V3 {
  const [a, b, c] = rot.map((d) => (d * Math.PI) / 180) as V3;
  const x: V3 = [v[0], v[1] * Math.cos(a) - v[2] * Math.sin(a), v[1] * Math.sin(a) + v[2] * Math.cos(a)];
  const y: V3 = [x[0] * Math.cos(b) + x[2] * Math.sin(b), x[1], -x[0] * Math.sin(b) + x[2] * Math.cos(b)];
  return [y[0] * Math.cos(c) - y[1] * Math.sin(c), y[0] * Math.sin(c) + y[1] * Math.cos(c), y[2]];
}
const [WIDE, BONNET, FRONT] = HALF;
const ROOF = 0.66;
const SILL = -0.43;
const corners = (low: V3, high: V3): V3[] => [low[0], high[0]].flatMap((x) => [low[1], high[1]].flatMap((y) => [low[2], high[2]].map((z): V3 => [x, y, z])));
const OUTLINE = [...corners([-WIDE - 0.1, -0.68, -FRONT], [WIDE + 0.1, BONNET, FRONT]), ...corners([-0.6, BONNET, -1.05], [0.6, ROOF, 0.02])];
const outlineOf = (s: Seen): V3[] => OUTLINE.map((p) => { const t = turned(s.car.rot, p); return [t[0] + s.car.pos[0], t[1] + s.car.pos[1], t[2] + s.car.pos[2]]; });

type Plane = { normal: V3; at: V3 };
const upTo = (normal: V3, at: V3): Plane => ({ normal, at });
const BODY: Plane[] = [upTo([1, 0, 0], [WIDE, 0, 0]), upTo([-1, 0, 0], [-WIDE, 0, 0]), upTo([0, 1, 0], [0, BONNET, 0]), upTo([0, -1, 0], [0, SILL, 0]), upTo([0, 0, 1], [0, 0, FRONT]), upTo([0, 0, -1], [0, 0, -FRONT])];
const RISE = ROOF - BONNET;
const CABIN: Plane[] = [upTo([RISE, 0.14, 0], [0.74, BONNET, 0]), upTo([-RISE, 0.14, 0], [-0.74, BONNET, 0]), upTo([0, 1, 0], [0, ROOF, 0]), upTo([0, -1, 0], [0, BONNET, 0]), upTo([0, 0.6, RISE], [0, BONNET, 0.62]), upTo([0, 0.27, -RISE], [0, BONNET, -1.32])];
function crosses(solid: Plane[], place: Seen['car'], eye: V3, point: V3): boolean {
  let [enter, leave] = [0, 1];
  for (const { normal, at } of solid) {
    const n = turned(place.rot, normal);
    const local = turned(place.rot, at);
    const origin: V3 = [local[0] + place.pos[0], local[1] + place.pos[1], local[2] + place.pos[2]];
    const [from, to] = [dot(n, less(eye, origin)), dot(n, less(point, origin))];
    if (from > 0 && to > 0) return false;
    if (from > 0) enter = Math.max(enter, from / (from - to));
    else if (to > 0) leave = Math.min(leave, from / (from - to));
  }
  return enter < leave;
}
const hiddenIn = (s: Seen, lens: Lens): string[] => [...s.person].filter(([, p]) => p[1] < 0 || crosses(BODY, s.car, lens.position, p) || crosses(CABIN, s.car, lens.position, p)).map(([name]) => name);

const reach = (points: (Pixel | null)[]): number => Math.max(...points.flatMap((a) => points.map((b) => (a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0))));
const moved = (a: Seen, b: Seen): number => Math.max(...[...a.person].map(([name, p]) => apart(p, b.person.get(name)!)));

const LIMITS = {
  margin: 16, personPx: 120, lyingPx: 100, carPx: 250, approach: 9, seenShare: 0.6,
  speedOff: 0.05, early: 0.45, late: 0.15, goesOn: 8, drop: 0.2, hipsDown: 0.35, crownDown: 0.9, thrown: 2, down: 20, rest: 10, restMove: 0.05, jump: 0.8,
} as const;

const knockedAt = (film: Seen[]): number => film.findIndex((s) => moved(film[0]!, s) > 0.02);
export const stillsOf = (film: Seen[]): [number, string][] => {
  const k = knockedAt(film);
  return [[k - 4, 'redraft2-before.png'], [k + 3, 'redraft2-knock.png'], [film.length - 1, 'redraft2-after.png']];
};

export function unseen(film: Seen[], lens: Lens = CAMERA): string[] {
  const out: string[] = [];
  const say = (ok: boolean, s: Seen, what: string): void => { if (!ok) out.push(`frame ${s.frame}: ${what}`); };
  const at = (s: Seen, name: string): V3 => s.person.get(name)!;
  const front = (s: Seen): number => s.car.pos[2] + FRONT;
  const speed = (k: number): number => apart(film[k]!.car.pos, film[k - 1]!.car.pos) * FPS;
  const k = knockedAt(film);
  if (k < LIMITS.approach + 4) return [`the person is ${k < 0 ? 'never moved from where they stand: no knock is shown' : `already moving at frame ${k}, before a viewer has seen them stand`}`];
  const first = film[0]!;
  const stood = at(first, 'hips');
  const last = film.length - 1;
  say(!outlineOf(first).some((p) => inside(onPicture(lens, p), 0)), first, 'the car is already in the picture, so nobody sees it arrive');
  film.forEach((s, n) => {
    const cut = [...s.person].filter(([, p]) => !inside(onPicture(lens, p), LIMITS.margin)).map(([name]) => name);
    say(cut.length === 0, s, `the person's ${cut.join(', ')} ${cut.length === 1 ? 'is' : 'are'} outside the picture`);
    const hidden = hiddenIn(s, lens);
    say(1 - hidden.length / s.person.size >= LIMITS.seenShare, s, `the car or the road hides the person's ${hidden.join(', ')}`);
    if (n < k) {
      const tall = reach([CROWN, 'foot_l', 'foot_r'].map((name) => onPicture(lens, at(s, name))));
      say(tall >= LIMITS.personPx, s, `the standing person is ${tall.toFixed(0)} px tall, under ${LIMITS.personPx}`);
    }
    if (n >= k - LIMITS.approach) say(outlineOf(s).some((p) => inside(onPicture(lens, p), LIMITS.margin)), s, 'the car coming at the person is not in the picture');
    if (n >= k) {
      const seen = outlineOf(s).map((p) => onPicture(lens, p));
      say(seen.every((p) => inside(p, LIMITS.margin)), s, 'part of the car is outside the picture');
      say(reach(seen) >= LIMITS.carPx, s, `the car is ${reach(seen).toFixed(0)} px long, under ${LIMITS.carPx}`);
    }
    if (n > 0 && n < k - 1) say(Math.abs(speed(n) - SPEED) <= LIMITS.speedOff, s, `the car comes at ${speed(n).toFixed(2)} m/s, not ${SPEED}`);
    if (n > k && n <= BRAKE_FRAME) say(speed(n) >= LIMITS.goesOn, s, `the car is down to ${speed(n).toFixed(2)} m/s before it brakes: it is stopped by the person`);
    if (n > 0) say(moved(film[n - 1]!, s) <= LIMITS.jump, s, `the person jumps ${moved(film[n - 1]!, s).toFixed(2)} m from the frame before`);
    if (n > last - LIMITS.down) {
      say(at(s, 'hips')[1] <= LIMITS.hipsDown, s, `the person's hips are ${at(s, 'hips')[1].toFixed(2)} m up: they are not down on the road`);
      say(at(s, CROWN)[1] <= LIMITS.crownDown, s, `the top of the person's head is ${at(s, CROWN)[1].toFixed(2)} m up: they are not down`);
    }
  });
  const [before, hit, end] = [film[k - 1]!, film[k]!, film[last]!];
  say(front(hit) - stood[2] >= -LIMITS.early, hit, `the person moves while the car is ${(stood[2] - front(hit)).toFixed(2)} m short of them`);
  say(front(before) - stood[2] <= LIMITS.late, before, `the car is ${(front(before) - stood[2]).toFixed(2)} m through the person, who hasn't moved`);
  const fold = film[k + 3]!;
  say(at(first, CROWN)[1] - at(fold, CROWN)[1] >= LIMITS.drop, fold, 'the knock\'s still shows a person who still stands upright');
  say(at(end, 'hips')[2] - stood[2] >= LIMITS.thrown, end, `the person ends ${(at(end, 'hips')[2] - stood[2]).toFixed(2)} m along the road from where they stood, under ${LIMITS.thrown}`);
  const lying = reach([...end.person.values()].map((p) => onPicture(lens, p)));
  say(lying >= LIMITS.lyingPx, end, `the person lying is ${lying.toFixed(0)} px long, under ${LIMITS.lyingPx}`);
  const settling = film[last - LIMITS.rest]!;
  const slid = apart(at(settling, 'hips'), at(end, 'hips'));
  say(slid <= LIMITS.restMove, end, `the person still slides: ${slid.toFixed(2)} m over the last ${LIMITS.rest} frames`);
  say(apart(settling.car.pos, end.car.pos) <= LIMITS.restMove, end, `the car still moves: ${apart(settling.car.pos, end.car.pos).toFixed(2)} m over the last ${LIMITS.rest} frames`);
  return out;
}

export function readings(film: Seen[]): string {
  const lens = CAMERA;
  const k = knockedAt(film);
  const px = (s: Seen): (Pixel | null)[] => [...s.person.values()].map((p) => onPicture(lens, p));
  const edges = film.flatMap((s) => px(s)).map((p) => (p ? Math.min(p[0], SIZE[0] - p[0], p[1], SIZE[1] - p[1]) : -1));
  const carEdges = film.slice(k).flatMap((s) => outlineOf(s).map((p) => onPicture(lens, p))).map((p) => (p ? Math.min(p[0], SIZE[0] - p[0], p[1], SIZE[1] - p[1]) : -1));
  const carLong = Math.min(...film.slice(k).map((s) => reach(outlineOf(s).map((p) => onPicture(lens, p)))));
  const most = Math.max(...film.map((s) => hiddenIn(s, lens).length));
  const jump = Math.max(...film.slice(1).map((s, n) => moved(film[n]!, s)));
  const end = film.at(-1)!;
  const slowest = Math.min(...film.slice(k + 1, BRAKE_FRAME + 1).map((s, i) => apart(s.car.pos, film[k + i]!.car.pos) * FPS));
  return `knocked at frame ${k}; the person ${reach(px(film[0]!)).toFixed(0)} px standing, ${reach(px(end)).toFixed(0)} px lying, never nearer an edge than ${Math.min(...edges).toFixed(0)} px; at most ${most} of ${end.person.size} points hidden; the car at least ${carLong.toFixed(0)} px long and ${Math.min(...carEdges).toFixed(0)} px from an edge from the knock on, ${slowest.toFixed(2)} m/s or more before it brakes; the person's largest step ${jump.toFixed(2)} m a frame, hips ending ${end.person.get('hips')!.map((v) => v.toFixed(2)).join(', ')}, crown ${end.person.get(CROWN)![1].toFixed(2)} m up; the car ending at ${end.car.pos[2].toFixed(2)}`;
}
