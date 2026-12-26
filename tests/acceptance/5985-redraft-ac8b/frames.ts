import { BRAKE_STEP, FIRST_FRAME, FOV, REST_TAIL_S, SIZE, STEP_RATE, groundSpeed, isCar, isFloor, isLaid, marksOf, restStep, stepOf, viewAt, wheelOf, type CarState, type Mark, type Scene, type V3, type View } from './scenes.ts';

export interface Image { width: number; height: number; rgba: Uint8Array }
export interface Frame { n: number; final: Image; ids: Image; picks: Map<number, string> }

const EDGE_PX = 8;
const CAR_SHARE = 0.03;
const WHEEL_PX = 60;
const OUTLINE_REACH = 3;
const STANDS_OUT = 20;
const TELLS_APART = 8;
const OUTLINE_SHARE = 0.85;
const MARK_REACH_M = 9;
const MARKS_SEEN = 4;
const WITHIN_ONE_PX = [0, -1, 1].flatMap((dy) => [0, -1, 1].map((dx): [number, number] => [dx, dy]));

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };

export function pixelOf(view: View, p: V3): [number, number] {
  const forward = unit(sub(view.aim, view.eye));
  const right = unit(cross(forward, [0, 1, 0]));
  const up = cross(right, forward);
  const d = sub(p, view.eye);
  const focal = Math.max(...SIZE) / 2 / Math.tan((FOV * Math.PI) / 360);
  return [SIZE[0] / 2 + (focal * dot(d, right)) / dot(d, forward), SIZE[1] / 2 - (focal * dot(d, up)) / dot(d, forward)];
}

function partsOf(f: Frame): (string | null)[] {
  return Array.from({ length: f.ids.width * f.ids.height }, (_, i) => {
    const o = i * 4;
    const pick = (f.ids.rgba[o]! + f.ids.rgba[o + 1]! * 256 + f.ids.rgba[o + 2]! * 65_536 + f.ids.rgba[o + 3]! * 16_777_216) >>> 0;
    return pick === 0 ? null : f.picks.get(pick) ?? `unknown:${pick}`;
  });
}

function lab(image: Image, x: number, y: number): V3 {
  const o = (y * image.width + x) * 4;
  const [r, g, b] = [0, 1, 2].map((c) => { const v = image.rgba[o + c]! / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }) as V3;
  const f = (t: number): number => (t > 216 / 24389 ? Math.cbrt(t) : (t * 24389) / 27 / 116 + 16 / 116);
  const X = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const Y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const Z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)];
}
const difference = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const median = (xs: number[]): number => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]! : 0);

export interface Reading {
  frame: number; centre: string | null; share: number; margin: number; wheels: Record<string, number>;
  outline: number; outlineApart: number; marks: number; marksMissed: string[]; markContrast: number;
}

export function read(s: Scene, f: Frame, car: CarState, marks: Mark[]): Reading {
  const [w, h] = SIZE;
  const parts = partsOf(f);
  const at = (x: number, y: number): string | null => (x < 0 || y < 0 || x >= w || y >= h ? null : parts[y * w + x]!);
  const view = viewAt(s, car);
  const [cx, cy] = pixelOf(view, car.pos as V3).map(Math.floor) as [number, number];
  let count = 0; let left = w; let right = -1; let top = h; let bottom = -1;
  const wheels: Record<string, number> = {};
  const edges: number[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const part = at(x, y);
    if (!isCar(part)) continue;
    count++; left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
    const wheel = wheelOf(part);
    if (wheel) wheels[wheel] = (wheels[wheel] ?? 0) + 1;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      if (isCar(at(x + dx, y + dy))) continue;
      const inside: [number, number] = [x - dx * (OUTLINE_REACH - 1), y - dy * (OUTLINE_REACH - 1)];
      const outside: [number, number] = [x + dx * OUTLINE_REACH, y + dy * OUTLINE_REACH];
      if (isCar(at(...inside)) && at(...outside) !== null && !isCar(at(...outside))) edges.push(difference(lab(f.final, ...inside), lab(f.final, ...outside)));
    }
  }
  const near = marks.filter((m) => Math.hypot(m.at[0] - car.pos[0]!, m.at[2] - car.pos[2]!) < MARK_REACH_M)
    .map((m) => ({ ...m, px: pixelOf(view, m.at).map(Math.floor) as [number, number] }))
    .filter((m) => m.px[0] >= EDGE_PX && m.px[1] >= EDGE_PX && m.px[0] < w - EDGE_PX && m.px[1] < h - EDGE_PX)
    .filter((m) => { const id = at(...m.px); return !isCar(id) && !isLaid(id); });
  const seen = near.flatMap((m) => {
    const px = WITHIN_ONE_PX.map(([dx, dy]): [number, number] => [m.px[0] + dx, m.px[1] + dy]).find((q) => at(...q) === m.id);
    return px ? [{ ...m, px }] : [];
  });
  const drawn = new Set(seen.map((m) => m.at));
  const contrasts = seen.flatMap((m) => {
    for (let r = 2; r < 40; r++) for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r]] as const) {
      if (isFloor(at(m.px[0] + dx, m.px[1] + dy)) && isFloor(at(m.px[0] + 2 * dx, m.px[1] + 2 * dy))) return [difference(lab(f.final, ...m.px), lab(f.final, m.px[0] + 2 * dx, m.px[1] + 2 * dy))];
    }
    return [];
  });
  return {
    frame: f.n, centre: at(cx, cy), share: count / (w * h), margin: count ? Math.min(left, top, w - 1 - right, h - 1 - bottom) : -1, wheels,
    outline: median(edges), outlineApart: edges.filter((d) => d >= TELLS_APART).length / Math.max(1, edges.length),
    marks: seen.length, marksMissed: near.filter((m) => !drawn.has(m.at)).map((m) => `${m.id} at (${m.px.join(', ')}) shows ${at(...m.px) ?? 'nothing'}`), markContrast: median(contrasts),
  };
}

export function framesNeeded(s: Scene, states: readonly CarState[]): number | null {
  const rest = restStep(states);
  const last = rest === null ? null : Math.ceil((rest / STEP_RATE + REST_TAIL_S) * s.fps);
  return last !== null && last <= s.span * s.fps ? last - FIRST_FRAME + 1 : null;
}

export function spanFailures(s: Scene, states: readonly CarState[]): string[] {
  const out: string[] = [];
  const from = groundSpeed(states[BRAKE_STEP - 1]!);
  if (Math.abs(from - s.speed) > 0.1 * s.speed) out.push(`${s.name}: ${CAR_NAME} rolls at ${from.toFixed(2)} m/s in the step before its brake, not at about ${s.speed} m/s`);
  if (framesNeeded(s, states) === null) out.push(`${s.name}: ${CAR_NAME} still moves ${REST_TAIL_S} s before the ${s.span} s it is given end, at ${groundSpeed(states[states.length - 1]!).toFixed(2)} m/s, so no recording shows it come to rest`);
  return out;
}
const CAR_NAME = 'the car';

export function frameFailures(s: Scene, r: Reading): string[] {
  const where = `${s.name}: frame ${r.frame}`;
  const out: string[] = [];
  if (!isCar(r.centre)) out.push(`${where}: ${CAR_NAME}'s baked centre falls on ${r.centre ?? 'nothing'}, not on the car`);
  if (r.margin < EDGE_PX) out.push(`${where}: ${CAR_NAME} comes within ${r.margin} px of the frame's edge`);
  if (r.share < CAR_SHARE) out.push(`${where}: ${CAR_NAME} fills ${(100 * r.share).toFixed(1)}% of the frame, under ${100 * CAR_SHARE}%`);
  if (Object.values(r.wheels).filter((n) => n >= WHEEL_PX).length < 2) out.push(`${where}: fewer than two wheels show ${WHEEL_PX} px: ${JSON.stringify(r.wheels)}`);
  if (r.outline < STANDS_OUT || r.outlineApart < OUTLINE_SHARE) out.push(`${where}: ${CAR_NAME}'s outline differs from what is behind it by a median of ${r.outline.toFixed(1)} and by ${TELLS_APART} or more along ${(100 * r.outlineApart).toFixed(0)}% of it (CIELAB)`);
  if (r.marksMissed.length) out.push(`${where}: a floor line isn't where the bake puts it: ${r.marksMissed[0]}`);
  if (r.marks < MARKS_SEEN) out.push(`${where}: ${r.marks} points of the floor's lines show beside the car, under ${MARKS_SEEN}`);
  if (r.markContrast < STANDS_OUT) out.push(`${where}: the floor's lines differ from the floor by ${r.markContrast.toFixed(1)} (CIELAB), under ${STANDS_OUT}`);
  return out;
}

export function readingsOf(s: Scene, frames: Iterable<Frame>, states: readonly CarState[]): Reading[] {
  const marks = marksOf(s);
  return Array.from(frames, (f) => read(s, f, states[stepOf(s, f.n)]!, marks));
}
