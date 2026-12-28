export interface Feel { coyote: number; buffer: number; to_run: number; to_stop: number; turn: number; air: number }
export interface Form { run: number; jump: number; climb: number; feel: Feel }
export interface Box { x0: number; y0: number; x1: number; y1: number }
export type Fault = 'none' | 'from_below' | 'floats' | 'instant' | 'no_coyote' | 'keeps_buffer' | 'fixed_windows';

export const G = 9.81;
export const DEFAULT_FEEL: Feel = { coyote: 0.12, buffer: 0.10, to_run: 0.15, to_stop: 0.10, turn: 2, air: 0.5 };
export const DEFAULT_CLIMB = 2;
export const FORM_FIELDS = ['run', 'jump', 'climb', 'coyote', 'buffer', 'to_run', 'to_stop', 'turn', 'air'] as const;
export const formRecord = (f: Form): number[] => [f.run, f.jump, f.climb, f.feel.coyote, f.feel.buffer, f.feel.to_run, f.feel.to_stop, f.feel.turn, f.feel.air];
export const windowSteps = (seconds: number, rate: number): number => Math.round(seconds * rate);

interface Body {
  x: number; y: number; hw: number; hh: number; vx: number; vy: number; friction: number;
  launch: boolean; on: number; ladder: number; since: number; spent: boolean; kept: number; floats: boolean; twice: boolean;
}

export class World2d {
  readonly bodies: Body[] = [];
  readonly shapes: Box[] = [];
  readonly ladders: Box[] = [];
  readonly g: number;
  readonly substeps: number;
  readonly ground: number;
  readonly fault: Fault;
  constructor(g: number, substeps: number, ground: number, fault: Fault = 'none') {
    this.g = g;
    this.substeps = substeps;
    this.ground = ground;
    this.fault = fault;
  }

  body(x: number, y: number, hw: number, hh: number, vx: number, vy: number, friction: number): number {
    if (this.bodies.length >= 64) return -1;
    this.bodies.push({ x, y, hw, hh, vx, vy, friction, launch: vy > 0, on: 0, ladder: 0, since: 0, spent: false, kept: 0, floats: false, twice: false });
    return this.bodies.length - 1;
  }
  oneWay(x0: number, y0: number, x1: number, y1: number): number {
    if (this.shapes.length >= 16) return -1;
    this.shapes.push({ x0, y0, x1, y1 });
    return this.shapes.length - 1;
  }
  ladder(x0: number, y0: number, x1: number, y1: number): number {
    if (this.ladders.length >= 16) return -1;
    this.ladders.push({ x0, y0, x1, y1 });
    return this.ladders.length - 1;
  }
  x(b: number): number { return this.bodies[b]!.x; }
  y(b: number): number { return this.bodies[b]!.y; }
  bottom(b: number): number { return this.bodies[b]!.y - this.bodies[b]!.hh; }
  stands(b: number): boolean {
    const a = this.bodies[b]!;
    return a.ladder === 0 && (a.y - a.hh <= 0 || a.on > 0);
  }

  sideMove(b: number, form: Form, rate: number, stickX: number, stickY: number, jump: boolean): void {
    const a = this.bodies[b]!;
    const fixed = this.fault === 'fixed_windows';
    const coyote = fixed ? 7 : Math.round(form.feel.coyote * rate);
    const buffer = fixed ? 6 : Math.round(form.feel.buffer * rate);
    const standing = this.stands(b);
    if (a.ladder === 0 && stickY !== 0) {
      for (let i = 0; i < this.ladders.length; i++) {
        const l = this.ladders[i]!;
        if (a.x - a.hw < l.x1 && a.x + a.hw > l.x0 && a.y - a.hh < l.y1 && a.y + a.hh > l.y0) { a.ladder = i + 1; a.on = 0; a.floats = false; break; }
      }
    }
    if (standing) { a.since = 0; a.spent = false; a.twice = false; } else a.since = a.since + 1;
    const earlier = a.kept > 0;
    if (jump) a.kept = buffer + 1;
    const inWindow = this.fault === 'no_coyote' ? !a.spent : !a.spent && a.since <= coyote;
    if (a.kept > 0 && (standing || a.ladder > 0 || inWindow)) {
      a.vy = Math.sqrt(2 * this.g * form.jump);
      a.launch = true;
      a.ladder = 0;
      a.on = 0;
      a.floats = false;
      if (this.fault === 'keeps_buffer' && earlier && !jump && !a.twice) a.twice = true;
      else { a.spent = true; a.kept = 0; a.twice = false; }
    }
    if (a.kept > 0) a.kept = a.kept - 1;
    if (a.ladder > 0) { a.vx = 0; a.vy = stickY * form.climb; return; }
    if (this.fault === 'instant') { a.vx = stickX * form.run; return; }
    const k = standing ? 1 : form.feel.air;
    const target = stickX * form.run;
    let v = a.vx;
    if (stickX === 0 || v * target < 0) {
      const d = (k * (stickX === 0 ? 1 : form.feel.turn) * (form.run / form.feel.to_stop)) / rate;
      v = v > 0 ? Math.max(0, v - d) : Math.min(0, v + d);
    } else {
      const d = (k * (form.run / form.feel.to_run)) / rate;
      v = v < target ? Math.min(target, v + d) : Math.max(target, v - d);
    }
    a.vx = v;
  }

  step(dt: number): void {
    const h = dt / this.substeps;
    for (let s = 0; s < this.substeps; s++) {
      for (const a of this.bodies) {
        if (a.ladder > 0) {
          const l = this.ladders[a.ladder - 1]!;
          a.x = a.x + a.vx * h;
          a.y = a.y + a.vy * h;
          if ((a.vy > 0 && a.y - a.hh >= l.y1) || (a.vy < 0 && a.y - a.hh <= l.y0)) { a.ladder = 0; a.vy = 0; if (this.fault === 'floats') a.floats = true; }
          if (a.y - a.hh < 0) a.y = a.hh;
          continue;
        }
        if (a.launch) { a.launch = false; a.on = 0; }
        else if (!a.floats) {
          a.vy = a.vy - this.g * h;
          if ((a.y - a.hh <= 0 || a.on > 0) && a.vy < 0) {
            const dv = Math.sqrt(a.friction * this.ground) * -a.vy;
            a.vy = 0;
            if (Math.abs(a.vx) <= dv) a.vx = 0;
            else a.vx = a.vx > 0 ? a.vx - dv : a.vx + dv;
          }
        }
        const bottom = a.y - a.hh;
        const top = a.y + a.hh;
        a.x = a.x + a.vx * h;
        a.y = a.y + a.vy * h;
        let landed = 0;
        for (let i = 0; i < this.shapes.length; i++) {
          const p = this.shapes[i]!;
          if (!(a.x - a.hw < p.x1 && a.x + a.hw > p.x0)) continue;
          if (a.vy < 0 && bottom >= p.y1 && a.y - a.hh < p.y1 && (landed === 0 || p.y1 > this.shapes[landed - 1]!.y1)) landed = i + 1;
          if (this.fault === 'from_below' && a.vy > 0 && top <= p.y0 && a.y + a.hh > p.y0) { a.y = p.y0 - a.hh; a.vy = 0; }
        }
        if (landed > 0) { a.y = this.shapes[landed - 1]!.y1 + a.hh; a.vy = 0; a.on = landed; }
        if (a.on > 0) {
          const p = this.shapes[a.on - 1]!;
          if (!(a.x - a.hw < p.x1 && a.x + a.hw > p.x0)) a.on = 0;
        }
        if (a.y - a.hh < 0) a.y = a.hh;
      }
    }
  }
}

export type Class = 'solid' | 'one_way' | 'ladder' | 'hazard';
export const CLASSES: Class[] = ['solid', 'one_way', 'ladder', 'hazard'];
export interface Row extends Box { class: Class }
export interface SideLevel { rows: Row[]; start: [number, number]; half: number; exit: Box }
export interface Put { step: number; stick?: [number, number]; jump?: true }
export interface Played { x: number[]; y: number[]; won: number[]; alive: number[]; facing: number[] }

export function playSide(level: SideLevel, form: Form, rate: number, steps: number, puts: Put[], fault: Fault = 'none'): Played {
  const w = new World2d(G, 1, 0.5, fault);
  for (const r of level.rows) {
    if (r.class === 'one_way') w.oneWay(r.x0, r.y0, r.x1, r.y1);
    if (r.class === 'ladder') w.ladder(r.x0, r.y0, r.x1, r.y1);
  }
  const hazards = level.rows.filter((r) => r.class === 'hazard');
  const b = w.body(level.start[0], level.start[1], level.half, level.half, 0, 0, 0);
  const out: Played = { x: [], y: [], won: [], alive: [], facing: [] };
  let stick: [number, number] = [0, 0];
  let alive = 1, won = 0, facing = 1;
  for (let k = 0; k < steps; k++) {
    let jump = false;
    for (const p of puts) {
      if (p.step !== k) continue;
      if (p.stick) stick = [p.stick[0] / 64, p.stick[1] / 64];
      if (p.jump) jump = true;
    }
    if (alive) {
      w.sideMove(b, form, rate, stick[0], stick[1], jump);
      w.step(1 / rate);
      if (stick[0] > 0) facing = 1;
      if (stick[0] < 0) facing = -1;
    }
    const x = w.x(b), y = w.y(b);
    for (const h of hazards) if (x - level.half < h.x1 && x + level.half > h.x0 && y - level.half < h.y1 && y + level.half > h.y0) alive = 0;
    if (x > level.exit.x0 && x < level.exit.x1 && y > level.exit.y0 && y < level.exit.y1) won = 1;
    out.x.push(x); out.y.push(y); out.won.push(won); out.alive.push(alive); out.facing.push(facing);
  }
  return out;
}

export const speedsOf = (xs: readonly number[], rate: number, before: number): number[] => xs.map((v, k) => (v - (k === 0 ? before : xs[k - 1]!)) * rate);
export const firstFall = (ys: readonly number[]): number => ys.findIndex((v, k) => k > 0 && v < ys[k - 1]!);
export function landingAfter(ys: readonly number[], from: number): number {
  for (let k = from + 1; k < ys.length; k++) if (!(ys[k]! < ys[k - 1]!)) return k;
  return -1;
}
export const rose = (ys: readonly number[], k: number): boolean => k > 0 && ys[k]! > ys[k - 1]!;
export function jumpSteps(ys: readonly number[]): number[] {
  const out: number[] = [];
  for (let k = 1; k < ys.length; k++) {
    const up = ys[k]! - ys[k - 1]!;
    const before = k > 1 ? ys[k - 1]! - ys[k - 2]! : 0;
    if (up > 0 && up >= before - 1e-12) out.push(k);
  }
  return out;
}

export const ONE_WAY = { ledge: { x0: -1, y0: 1.8, x1: 1, y1: 2 } as Box, half: 0.25, speed: 7, rate: 120, steps: 180 };
export function oneWayRun(fault: Fault = 'none', o: { ledge: Box; half: number; speed: number; rate: number; steps: number } = ONE_WAY): number[] {
  const w = new World2d(G, 1, 0.5, fault);
  w.oneWay(o.ledge.x0, o.ledge.y0, o.ledge.x1, o.ledge.y1);
  const b = w.body(0, o.half, o.half, o.half, 0, o.speed, 0);
  const out: number[] = [];
  for (let k = 0; k < o.steps; k++) {
    w.step(1 / o.rate);
    out.push(w.y(b) - o.half);
  }
  return out;
}

export const LADDER = { region: { x0: -0.5, y0: -0.005, x1: 0.5, y1: 3.995 } as Box, half: 0.25, rate: 120, steps: 270, held: 240, let: 60 };
export function ladderRun(fault: Fault = 'none', form: Form = { run: 6, jump: 1.5, climb: DEFAULT_CLIMB, feel: DEFAULT_FEEL }): { speed: number[]; held: number[]; drift: number[] } {
  const w = new World2d(G, 1, 0.5, fault);
  const r = LADDER.region;
  w.ladder(r.x0, r.y0, r.x1, r.y1);
  const climber = w.body(0, LADDER.half, LADDER.half, LADDER.half, 0, 0, 0);
  const holder = w.body(0, LADDER.half, LADDER.half, LADDER.half, 0, 0, 0);
  const speed: number[] = [], held: number[] = [], drift: number[] = [];
  let at = 0;
  for (let k = 0; k < LADDER.steps; k++) {
    const before = [w.y(climber), w.y(holder)];
    w.sideMove(climber, form, LADDER.rate, 0, k < LADDER.held ? 1 : 0, false);
    w.sideMove(holder, form, LADDER.rate, 0, k < LADDER.let ? 1 : 0, false);
    w.step(1 / LADDER.rate);
    speed.push((w.y(climber) - before[0]!) * LADDER.rate);
    held.push((w.y(holder) - before[1]!) * LADDER.rate);
    if (k === LADDER.let - 1) at = w.y(holder);
    drift.push(k < LADDER.let ? 0 : w.y(holder) - at);
  }
  return { speed, held, drift };
}

export const SIDE_MOVE = { rate: 60, steps: 40, half: 0.25, high: 100.25, release: 12, again: 21, flip: 33 };
export const sideMoveStick = (k: number): number => (k < SIDE_MOVE.release ? 1 : k < SIDE_MOVE.again ? 0 : k < SIDE_MOVE.flip ? 1 : -1);
export function sideMoveRun(fault: Fault = 'none', form: Form = { run: 6, jump: 1.5, climb: DEFAULT_CLIMB, feel: DEFAULT_FEEL }): [number, number][] {
  const w = new World2d(G, 1, 0.5, fault);
  const ground = w.body(0, SIDE_MOVE.half, SIDE_MOVE.half, SIDE_MOVE.half, 0, 0, 0);
  const air = w.body(0, SIDE_MOVE.high, SIDE_MOVE.half, SIDE_MOVE.half, 0, 0, 0);
  const out: [number, number][] = [];
  for (let k = 0; k < SIDE_MOVE.steps; k++) {
    const before = [w.x(ground), w.x(air)];
    w.sideMove(ground, form, SIDE_MOVE.rate, sideMoveStick(k), 0, false);
    w.sideMove(air, form, SIDE_MOVE.rate, 1, 0, false);
    w.step(1 / SIDE_MOVE.rate);
    out.push([(w.x(ground) - before[0]!) * SIDE_MOVE.rate, (w.x(air) - before[1]!) * SIDE_MOVE.rate]);
  }
  return out;
}
