import type { P2, Rules } from './rules.ts';

export interface Unit { x: number; y: number; facing: number; side: 1 | 2; alive: boolean }
export const ATTACK = 0, DEFEND = 1;
export type Phase = typeof ATTACK | typeof DEFEND;

const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi);
export function targetOf(r: Rules, slot: number, side: 1 | 2, phase: Phase, ball: P2): P2 {
  const s = r.slots[slot]!, turned = side === 1 ? 1 : -1;
  const home = phase === ATTACK ? s.home.attack : s.home.defend;
  return [0, 1].map((j) => turned * clamp(clamp(home[j]! + s.pull[j]! * turned * ball[j]!, s.band.min[j]!, s.band.max[j]!), -r.pitch[j]! / 2, r.pitch[j]! / 2)) as P2;
}

const DEG = 180 / Math.PI;
export function arrival(r: Rules, u: Unit, x: number, y: number): number {
  const dx = x - u.x, dy = y - u.y, away = Math.sqrt(dx * dx + dy * dy);
  if (away === 0) return 0;
  const off = Math.abs(Math.atan2(dy, dx) * DEG - u.facing) % 360;
  return away / r.speeds.top + Math.min(off, 360 - off) / r.speeds.turn;
}

export function leastTotal(cost: number[][]): number {
  const n = cost.length;
  const best = new Float64Array(1 << n).fill(Infinity);
  best[0] = 0;
  for (let taken = 0; taken < 1 << n; taken++) {
    let row = 0;
    for (let bits = taken; bits; bits &= bits - 1) row++;
    if (row === n) continue;
    for (let j = 0; j < n; j++) {
      if (taken & (1 << j)) continue;
      const next = taken | (1 << j);
      best[next] = Math.min(best[next]!, best[taken]! + cost[row]![j]!);
    }
  }
  return best[(1 << n) - 1]!;
}
export function greedyTotal(cost: number[][]): number {
  const free = new Set(cost.map((_, j) => j));
  return cost.reduce((sum, row) => {
    const j = [...free].reduce((a, b) => (row[b]! < row[a]! ? b : a));
    free.delete(j);
    return sum + row[j]!;
  }, 0);
}
export const between = (a: Unit, b: Unit): number => Math.hypot(a.x - b.x, a.y - b.y);

const SAMPLE = 0.01, CLOSEST = 0.25;
export type Path = 'open' | 'closed' | 'undecided';
export interface Judged { path: Path; clearance: number; margin: number }
export function pathOf(r: Rules, from: Unit, to: Unit, opponents: Unit[]): Judged {
  const [dx, dy] = [to.x - from.x, to.y - from.y], length = Math.hypot(dx, dy), n = Math.ceil(length / SAMPLE), half = SAMPLE / 2;
  let margin = Infinity, clearance = Infinity;
  for (const o of opponents) {
    if (!o.alive) continue;
    const along = clamp(((o.x - from.x) * dx + (o.y - from.y) * dy) / (length * length), 0, 1);
    clearance = Math.min(clearance, Math.hypot(from.x + along * dx - o.x, from.y + along * dy - o.y));
    for (let i = 0; i <= n; i++) {
      const at = Math.min(i * SAMPLE, length) / length;
      margin = Math.min(margin, arrival(r, o, from.x + at * dx, from.y + at * dy) + r.speeds.reaction - (at * length) / r.speeds.pass);
    }
  }
  const error = half / r.speeds.top + half / r.speeds.pass + ((half / clearance) * DEG) / r.speeds.turn;
  const path = clearance < CLOSEST || Math.abs(margin) <= 2 * error ? 'undecided' : margin > 0 ? 'open' : 'closed';
  return { path, clearance, margin };
}

export const CALL = { none: 0, goal: 1, throwIn: 2, corner: 3, goalKick: 4, offside: 5, foul: 6, period: 7 } as const;
export const EVENT = { none: 0, pass: 1, shot: 2, touch: 3, tackle: 4, restart: 5 } as const;
export interface Event { kind: number; unit: number; other: number }
export interface Recorded { pos: P2[]; side: number[]; alive: number[]; ball: [number, number, number]; holder: number; events: Event[] }
export interface Judgement { code: number; pass: number }

const secondGreatest = (xs: number[]): number => [...xs].sort((a, b) => b - a)[1] ?? -Infinity;
interface Crossing { at: number; code: number; to: number }
export function callsOf(r: Rules, rate: number, run: Recorded[]): Judgement[] {
  const [halfL, halfW] = [r.pitch[0] / 2, r.pitch[1] / 2], radius = r.ball.radius;
  let sum = 0;
  const ends = r.periods.map((s) => Math.round(rate * (sum += s)));
  let [period, dead, to, last, free, pass, holder] = [0, true, 1, -1, false, -1, -1];
  let flagged = new Set<number>();
  return run.map((now, k) => {
    const sideOf = (u: number): number => now.side[u]!;
    const before = run[k - 1]?.ball ?? now.ball;
    let foul: Event | undefined, offside = false;
    const takes = (u: number): void => {
      last = u;
      if (flagged.has(u)) offside = true;
      if (!offside) flagged = new Set();
    };
    for (const e of now.events) {
      const alive = now.alive[e.unit] === 1;
      if (dead) {
        if (e.kind === EVENT.restart && alive && sideOf(e.unit) === to) { dead = false; holder = last = e.unit; flagged = new Set(); }
        continue;
      }
      if ((e.kind === EVENT.pass || e.kind === EVENT.shot) && e.unit === holder) {
        flagged = new Set();
        if (e.kind === EVENT.pass) {
          pass = k;
          if (r.offside && !free) flagged = flaggedAt(now, e.unit);
        }
        [holder, last, free] = [-1, e.unit, false];
      } else if (e.kind === EVENT.touch && alive) {
        takes(e.unit);
        holder = -1;
      } else if (e.kind === EVENT.tackle && alive) {
        if (e.other === holder && holder >= 0) { takes(e.unit); holder = e.unit; } else foul ??= e;
      }
    }
    if (!dead && now.holder >= 0 && now.holder !== holder) takes(now.holder);
    holder = dead ? -1 : now.holder;
    const called = (code: number, given: number): Judgement => {
      [dead, to, holder, free] = [true, given, -1, code === CALL.throwIn || code === CALL.corner || code === CALL.goalKick];
      flagged = new Set();
      return { code, pass: code === CALL.offside ? pass : -1 };
    };
    if (k === ends[period]) {
      period += 1;
      return called(CALL.period, period < ends.length ? 1 + (period % 2) : 0);
    }
    if (dead) return { code: CALL.none, pass: -1 };
    if (foul) return called(CALL.foul, sideOf(foul.other));
    if (offside) return called(CALL.offside, 3 - sideOf(last));
    const crossings = [crossGoalLine(), crossTouchline()].filter((c): c is Crossing => c !== undefined);
    const first = crossings.reduce<Crossing | undefined>((a, c) => (a && a.at <= c.at ? a : c), undefined);
    return first ? called(first.code, first.to) : { code: CALL.none, pass: -1 };

    function crossed(axis: 0 | 1, half: number): { at: number; point: number[] } | undefined {
      const past = half + radius, a = before[axis], b = now.ball[axis];
      if (Math.abs(b) <= past) return undefined;
      const was = Math.abs(a) > past && Math.sign(a) === Math.sign(b);
      const at = was ? 0 : (Math.sign(b) * past - a) / (b - a);
      return { at, point: was ? now.ball : now.ball.map((v, j) => before[j]! + at * (v - before[j]!)) };
    }
    function crossGoalLine(): Crossing | undefined {
      const c = crossed(0, halfL);
      if (!c) return undefined;
      const attacks = now.ball[0] > 0 ? 1 : 2;
      if (Math.abs(c.point[1]!) + radius < r.goal.width / 2 && c.point[2]! + radius < r.goal.height) return { at: c.at, code: CALL.goal, to: 3 - attacks };
      return sideOf(last) === attacks ? { at: c.at, code: CALL.goalKick, to: 3 - attacks } : { at: c.at, code: CALL.corner, to: attacks };
    }
    function crossTouchline(): Crossing | undefined {
      const c = crossed(1, halfW);
      return c && { at: c.at, code: CALL.throwIn, to: 3 - sideOf(last) };
    }
  });
}
export function flaggedAt(now: Recorded, passer: number): Set<number> {
  const side = now.side[passer]!, turned = side === 1 ? 1 : -1;
  const ahead = (u: number): number => turned * now.pos[u]![0];
  const live = now.pos.map((_, u) => u).filter((u) => now.alive[u] === 1);
  const line = Math.max(secondGreatest(live.filter((u) => now.side[u] !== side).map(ahead)), turned * now.ball[0], 0);
  return new Set(live.filter((u) => u !== passer && now.side[u] === side && ahead(u) > line));
}
