import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect } from 'vitest';
import {
  CARGO_ENV, REPO, TARGET, TIMEOUT, arr, isObject, names, obj, physics, show, statesOf, type JsonObject, type JsonValue, type PhysicsPlanted, type State,
} from '../1834/helpers.ts';
import { errorsIn, fmt, near } from '../5987/helpers.ts';
import {
  AIR_DENSITY, ALOFT, ALPHA_READ, CLIFF, CLIFF_BACK, CLIFF_FACE, CLIMBER, CLIMB_FROM, CRAFT, CRAFT_ANGLE, CRAFT_AREA, CRAFT_MASS, CRATE,
  CRATE_MASS, DRAG_READ, ELEVATOR, FALLER, FLIGHT_STEPS, FLYER, FLY_SPEED, G, HOVERER, LIFT_READ, PILL_RADIUS, PULL, RAD, RATE, SCALE,
  SKY_TRACK, TAIL, TAIL_ARM, TAIL_DEFLECT, TAIL_INERTIA, TAIL_TRACK, TAKEOFF_STEPS, TAKEOFF_TRACK, WALKER, WHEELS, WING, WIND_SPEED, bake, grounded,
  skyWorld, tailWorld, takeoffWorld, windTunnel, type Wheel,
} from './worlds.ts';

export {
  TIMEOUT, asTrack, keptText, prebuild, prebuildShows, presented, putEvidence, runShow, scenario, show, showCall, showWith, statesOf, useTemp,
  type JsonObject, type JsonValue, type Kept, type State,
} from '../1834/helpers.ts';
export { errorsIn, firstDiff, fmt, hashes, near, seekCall, seekFailures } from '../5987/helpers.ts';

export const AC = {
  1: '#5989.09de767d', 2: '#5989.e6f5e8ed', 3: '#5989.31e2dc93', 4: '#5989.20979f86', 5: '#5989.71d4c987', 6: '#5989.3b06f24c', 7: '#5989.5116394f',
} as const;

export type Planted = 'wing_rises_past_stall' | 'wing_drag_zero_only' | 'wing_ignores_deflect' | 'wing_ignores_body_velocity' | 'flight_skips_controller';
export const RISES: Planted = 'wing_rises_past_stall';
export const ZERO_DRAG: Planted = 'wing_drag_zero_only';
export const IGNORES_DEFLECT: Planted = 'wing_ignores_deflect';
export const IGNORES_VELOCITY: Planted = 'wing_ignores_body_velocity';
export const SKIPS_CONTROLLER: Planted = 'flight_skips_controller';

export function ask(calls: JsonObject[], planted?: Planted, where = ''): JsonObject[] {
  return physics(calls, { ...(planted ? { planted: planted as unknown as PhysicsPlanted } : {}), where: where || (planted ?? '') });
}

export const isObjectList = (v: JsonValue | undefined): JsonObject[] => (Array.isArray(v) ? v.filter(isObject) : []);

export function caughtNaming(failures: readonly string[], named: RegExp, planted: Planted): void {
  expect(failures.length, `${planted}: the judge that passes the real program finds nothing wrong`).toBeGreaterThan(0);
  expect(failures.some((f) => named.test(f)), `${planted}: a failure matches ${String(named)}: ${failures.join(' | ')}`).toBe(true);
}

function seriesOf(reply: JsonObject, id: string, steps: number, what: string): JsonValue[] {
  expect(reply['ok'], `${what} is baked: ${show(reply)}`).toBe(true);
  const s = arr(obj(obj(reply['outputs'], `${what}: outputs`)['series'], `${what}: outputs.series`)[id], `${what}: outputs.series.${id}`);
  expect(s.length, `${what}: outputs.series.${id} holds the built state's reading and one a step`).toBe(steps + 1);
  return s;
}
function numbersOf(reply: JsonObject, id: string, steps: number, what: string): number[] {
  return seriesOf(reply, id, steps, what).map((v, k) => {
    const x = Array.isArray(v) && v.length === 1 ? v[0] : v;
    expect(typeof x, `${what}: outputs.series.${id}[${k}] is a number, got ${show(v)}`).toBe('number');
    return x as number;
  });
}

const LIFT_SLOPE = 5;
const STALL = 15;
const AFTER_STALL = 0.6;
const DRAG_ZERO = 0.02;
const EFFICIENCY = 0.8;
export function liftCoefficient(deg: number): number {
  const peak = LIFT_SLOPE * STALL * RAD;
  if (deg <= STALL) return LIFT_SLOPE * deg * RAD;
  return peak * (1 + (AFTER_STALL - 1) * Math.min(1, (deg - STALL) / 10));
}
const TUNNEL_PUSH = 0.5 * AIR_DENSITY * WIND_SPEED ** 2 * 2;
const liftAt = (deg: number): number => TUNNEL_PUSH * liftCoefficient(deg);
export const pressAt = (deg: number): number => CRATE_MASS * G - liftAt(deg);
export const RISING_PRESS = CRATE_MASS * G - TUNNEL_PUSH * LIFT_SLOPE * 20 * RAD;
const dragAt = (deg: number): number => TUNNEL_PUSH * (DRAG_ZERO + liftCoefficient(deg) ** 2 / (Math.PI * 8 * EFFICIENCY));
export const downwindAt = (deg: number): number => dragAt(deg) / CRATE_MASS;
export const ZERO_DRAG_DOWNWIND = (TUNNEL_PUSH * DRAG_ZERO) / CRATE_MASS;

export const PRESS_FROM = 3;
export const PRESS_STEPS = RATE;
export interface Press { deg: number; force: number[]; lift: number[]; alpha: number[] }
export function pressesAt(degs: readonly number[], planted?: Planted): Press[] {
  const replies = ask(degs.map((d) => bake(windTunnel(d, 0.5), PRESS_STEPS, [], [CRATE])), planted, 'the box on the floor of friction 0.5');
  return degs.map((deg, i) => {
    const what = `the box with its wing at ${deg}°`;
    return { deg, force: numbersOf(replies[i]!, SCALE, PRESS_STEPS, what), lift: numbersOf(replies[i]!, LIFT_READ, PRESS_STEPS, what), alpha: numbersOf(replies[i]!, ALPHA_READ, PRESS_STEPS, what) };
  });
}
const farthest = (xs: readonly number[], want: number): { k: number; x: number } => {
  let k = PRESS_FROM;
  for (let i = PRESS_FROM; i < xs.length; i += 1) if (Math.abs(xs[i]! - want) > Math.abs(xs[k]! - want)) k = i;
  return { k, x: xs[k]! };
};
export function pressFailures(p: Press): string[] {
  const out: string[] = [];
  const at = `${WING}, its chord at ${p.deg}° to the wind`;
  const press = farthest(p.force, pressAt(p.deg));
  if (!near(press.x, pressAt(p.deg), 0.01)) out.push(`${at}: the floor presses ${CRATE} with ${fmt(press.x, 4)} N at step ${press.k}, not m g − L = ${fmt(pressAt(p.deg), 4)} N within 1%`);
  const lift = farthest(p.lift, liftAt(p.deg));
  if (!near(lift.x, liftAt(p.deg), 0.01)) out.push(`${at}: its lift reads ${fmt(lift.x, 4)} N at step ${lift.k}, not ½ ρ v² S C_L = ${fmt(liftAt(p.deg), 4)} N within 1%`);
  const alpha = farthest(p.alpha, p.deg);
  if (!near(alpha.x, p.deg, 0.01)) out.push(`${at}: its alpha reads ${fmt(alpha.x, 4)}° at step ${alpha.k}, not ${p.deg}° within 1%`);
  return out;
}

export interface Drift { deg: number; downwind: number; drag: number }
export function driftsAt(degs: readonly number[], planted?: Planted): Drift[] {
  const replies = ask(degs.map((d) => bake(windTunnel(d, 0), 1, [], [CRATE])), planted, 'the box on the floor of friction 0');
  return degs.map((deg, i) => {
    const what = `the box with its wing at ${deg}° on the floor of friction 0`;
    const a = seriesOf(replies[i]!, PULL, 1, what)[1];
    expect(Array.isArray(a) && a.length === 3, `${what}: its acceleration is a vector, got ${show(a)}`).toBe(true);
    return { deg, downwind: -(a as number[])[2]!, drag: numbersOf(replies[i]!, DRAG_READ, 1, what)[1]! };
  });
}
export function driftFailures(d: Drift): string[] {
  const out: string[] = [];
  const at = `${WING}, its chord at ${d.deg}° to the wind`;
  if (!near(d.downwind, downwindAt(d.deg), 0.01)) out.push(`${at}: ${CRATE}'s acceleration downwind over its first step is ${fmt(d.downwind, 4)} m/s², not D ÷ m = ${fmt(downwindAt(d.deg), 4)} m/s² within 1%`);
  if (!near(d.drag, dragAt(d.deg), 0.01)) out.push(`${at}: its drag reads ${fmt(d.drag, 4)} N, not ${fmt(dragAt(d.deg), 4)} N within 1%`);
  return out;
}

export const TAIL_TURN = (0.5 * AIR_DENSITY * WIND_SPEED ** 2 * 1 * LIFT_SLOPE * TAIL_DEFLECT * RAD * TAIL_ARM) / TAIL_INERTIA / RATE / RAD;
export function tailTurn(planted?: Planted): number {
  const [reply] = ask([bake(tailWorld(), 1, TAIL_TRACK, [CRATE])], planted, 'the tail wing');
  return statesOf(reply!, CRATE, 2, 'the tail wing')[1]!.angular[0];
}
export function tailFailures(turn: number): string[] {
  return near(turn, TAIL_TURN, 0.01) ? [] : [`${ELEVATOR}: a set of ${TAIL}'s deflect to ${TAIL_DEFLECT}° turns ${CRATE} at ${fmt(turn, 4)}°/s about X after one step, not ${fmt(TAIL_TURN, 4)}°/s within 1%`];
}

export const LIFTOFF = Math.sqrt((2 * CRAFT_MASS * G) / (AIR_DENSITY * CRAFT_AREA * liftCoefficient(CRAFT_ANGLE)));
export const NOT_BEFORE = 37.9;
export const NOT_AFTER = LIFTOFF * 1.03;
export interface Takeoff { speeds: number[]; ends: Record<Wheel, number[]> }
export function takeoffOf(planted?: Planted): Takeoff {
  const what = 'the takeoff';
  const [reply] = ask([bake(takeoffWorld(), TAKEOFF_STEPS, TAKEOFF_TRACK, [CRAFT])], planted, what);
  const speeds = statesOf(reply!, CRAFT, TAKEOFF_STEPS + 1, what).map((s) => Math.hypot(...s.linear));
  const rows = arr(reply!['occurrences'], `${what}: occurrences`).filter(isObject).filter((r) => r['kind'] === 'contact_end');
  const ends = Object.fromEntries(WHEELS.map((w) => [w, rows.filter((r) => r['a'] === `${CRAFT}#${w}` || r['b'] === `${CRAFT}#${w}`).map((r) => r['step'] as number)])) as Record<Wheel, number[]>;
  return { speeds, ends };
}
export function takeoffFailures(t: Takeoff): string[] {
  return WHEELS.flatMap((w) => {
    const first = t.ends[w][0];
    const fastest = t.speeds.reduce((a, b) => Math.max(a, b), 0);
    if (first === undefined) return [`${CRAFT}: wheel ${w} never writes contact_end, though its speed reaches ${fmt(fastest, 4)} m/s; it is due by ${fmt(LIFTOFF, 4)} m/s within 3%`];
    const early = t.ends[w].find((k) => t.speeds[k]! < NOT_BEFORE);
    if (early !== undefined) return [`${CRAFT}: wheel ${w} writes contact_end at step ${early} at ${fmt(t.speeds[early]!, 4)} m/s, before ${NOT_BEFORE} m/s`];
    return t.speeds.slice(0, first + 1).some((v) => v > NOT_AFTER) ? [`${CRAFT}: wheel ${w} first writes contact_end at step ${first}, after its speed passed ${fmt(LIFTOFF, 4)} m/s by more than 3%`] : [];
  });
}

export const RISE = 0.5 * (14.715 - G) * 1 ** 2;
export interface Flight { hoverer: State[]; climber: State[]; faller: State[]; walker: State[]; flyer: State[]; grounded: Record<string, number[]> }
export function flightOf(planted?: Planted): Flight {
  const what = 'the characters that fly';
  const [reply] = ask([bake(skyWorld(), FLIGHT_STEPS, SKY_TRACK, [HOVERER, CLIMBER, FALLER, WALKER, FLYER])], planted, what);
  const of = (id: string): State[] => statesOf(reply!, id, FLIGHT_STEPS + 1, what);
  return {
    hoverer: of(HOVERER), climber: of(CLIMBER), faller: of(FALLER), walker: of(WALKER), flyer: of(FLYER),
    grounded: Object.fromEntries([CLIMBER, FALLER, WALKER].map((id) => [id, numbersOf(reply!, grounded(id), FLIGHT_STEPS, what)])),
  };
}
export function hoverFailures(f: Flight): string[] {
  const off = f.hoverer.map((s) => Math.abs(s.pos[1] - ALOFT));
  const k = off.indexOf(Math.max(...off));
  return off[k]! <= 0.001 ? [] : [`${HOVERER}: under a lift of 9.81 m/s² it is ${fmt(off[k]! * 1000, 4)} mm from its height at step ${k}, not within 1 mm for 5 s`];
}
export function climbFailures(f: Flight): string[] {
  const out: string[] = [];
  const rose = f.climber[CLIMB_FROM + RATE]!.pos[1] - f.climber[CLIMB_FROM]!.pos[1];
  if (!near(rose, RISE, 0.02)) out.push(`${CLIMBER}: under a lift of 14.715 m/s² it rises ${fmt(rose, 4)} m in 1 s from the ground, not ${fmt(RISE, 4)} m within 2%`);
  const [before, after] = [f.grounded[CLIMBER]![CLIMB_FROM], f.grounded[CLIMBER]![CLIMB_FROM + RATE]];
  if (before !== 1 || after !== 0) out.push(`${CLIMBER}: grounded reads ${String(before)} as its lift starts and ${String(after)} a second later, not 1 and 0`);
  return out;
}
export function fallFailures(f: Flight): string[] {
  const out: string[] = [];
  const k = f.faller.findIndex((s, i) => Math.abs(s.pos[1] - f.walker[i]!.pos[1]) > 0.001);
  if (k >= 0) out.push(`${FALLER}: under a lift of 0 its height at step ${k} is ${fmt(f.faller[k]!.pos[1])} m, where a character body without fly is at ${fmt(f.walker[k]!.pos[1])} m`);
  const [mine, plain] = [f.grounded[FALLER]![FLIGHT_STEPS], f.grounded[WALKER]![FLIGHT_STEPS]];
  if (mine !== 1 || plain !== 1) out.push(`${FALLER}: after its fall grounded reads ${String(mine)}, and ${String(plain)} on a character body without fly, not 1 and 1`);
  return out;
}
export function wallFailures(f: Flight): string[] {
  const front = f.flyer.map((s) => s.pos[2] + PILL_RADIUS);
  const inside = front.findIndex((z) => z > CLIFF_FACE && z < CLIFF_BACK + 2 * PILL_RADIUS);
  if (inside >= 0) return [`${CLIFF}: ${FLYER}'s capsule is ${fmt(front[inside]! - CLIFF_FACE, 4)} m inside the shape ${CLIFF} at step ${inside}, flying into it at ${FLY_SPEED} m/s`];
  const gap = CLIFF_FACE - front[FLIGHT_STEPS]!;
  return gap >= 0 && gap <= 0.02 && Math.abs(f.flyer[FLIGHT_STEPS]!.linear[2]) < 0.001 ? [] : [`${CLIFF}: ${FLYER} ends ${fmt(gap, 4)} m from the shape ${CLIFF} at ${fmt(f.flyer[FLIGHT_STEPS]!.linear[2], 4)} m/s toward it, not stopped at it`];
}

type Fields = [string, RegExp, string][];
const row = (lists: JsonObject[], kind: string): JsonObject | undefined =>
  lists.find((e) => e['kind'] === kind || (typeof e['name'] === 'string' && new RegExp(`(^|[.@:/])${kind}$`).test(e['name'])));
function fieldFailures(entry: JsonObject | undefined, kind: string, want: Fields): string[] {
  if (!entry) return [`the physics module's row lists no entry for ${kind}`];
  const fields = isObject(entry['fields']) ? entry['fields'] : {};
  return want.flatMap(([name, text, says]) => {
    const key = Object.keys(fields).find((k) => k === name || k.endsWith(`.${name}`));
    if (key === undefined) return [`${String(entry['name'])}: lists no field ${name}; its fields are ${Object.keys(fields).join(', ')}`];
    return text.test(String(fields[key])) ? [] : [`${String(entry['name'])}: its field ${name} reads ${JSON.stringify(fields[key])}, not ${says}`];
  });
}
const says = (name: string, unit: string, value: string): [string, RegExp, string] =>
  [name, new RegExp(`${unit.replace(/[/().+]/g, '\\$&')}.*=\\s*${value.replace(/[.+]/g, '\\$&')}(?![\\d.])`), `${unit} = ${value}`];
export function kindFailures(lists: JsonObject[]): string[] {
  return [
    ...fieldFailures(row(lists, 'wing'), 'wing', [
      ['at', /\bm\b/, 'a local point, m'], ['chord', /=\s*\+Z/, 'a local direction = +Z'], ['span', /=\s*\+X/, 'a local direction = +X'], ['area', /m²/, 'm²'],
      says('lift_slope', '1/rad', '5'), says('stall', 'deg', '15'), says('after_stall', '', '0.6'), says('drag_zero', '', '0.02'), says('aspect', '', '6'),
      says('efficiency', '', '0.8'), says('deflect', 'deg', '0'), says('deflect_max', 'deg', '25'), ['air', /=\s*none/, 'a wind force ID = none'], says('air_density', 'kg/m³', '1.225'),
    ]),
    ...fieldFailures(row(lists, 'character'), 'character', [says('fly.lift_max', 'm/s²', '20')]),
    ...fieldFailures(row(lists, 'lift'), 'lift', [['accel', /m\/s²/, 'm/s²']]),
  ];
}

export function refusalFailures(reply: JsonObject | undefined, path: RegExp, words: string[], what: string): string[] {
  const errors = errorsIn(reply);
  if (errors.length === 0) return [`${what} isn't refused at check`];
  return errors.some((e) => path.test(String(e['path'])) && words.every((w) => names(e, w))) ? [] : [`${what} is refused, but no error at ${String(path)} names ${words.join(' and ')}: ${show(errors)}`];
}

const made: string[] = [];
let base: { bin: string; error: string } | undefined;
export function useBase(): () => string {
  beforeAll(() => { try { baseBin(); } catch { base = base ?? { bin: '', error: 'the merge base build did not run' }; } }, TIMEOUT);
  afterAll(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); base = undefined; });
  return () => {
    const b = baseBin();
    expect(b.error, 'the merge base\'s deep-physics builds').toBe('');
    return b.bin;
  };
}
function baseBin(): { bin: string; error: string } {
  if (base) return base;
  let sha = '';
  try { sha = execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' }).trim(); } catch (e) { throw Error(`BLOCKED: no merge base with origin/main: ${(e as Error).message}`); }
  const dir = join(TARGET, 'acceptance-5989-base', sha.slice(0, 12));
  const done = join(dir, '.exported');
  if (!existsSync(done)) {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const tar = join(dir, '..', `${sha.slice(0, 12)}.tar`);
    execFileSync('git', ['archive', '--format=tar', '-o', tar, sha], { cwd: REPO });
    execFileSync('tar', ['-xf', tar, '-C', dir]);
    rmSync(tar, { force: true });
    writeFileSync(done, sha);
  }
  const run = spawnSync('cargo', ['build', '--locked', '-p', 'deep-physics-rapier', '--bin', 'deep-physics'], {
    cwd: dir, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, ...CARGO_ENV, CARGO_TARGET_DIR: join(dir, 'target') },
  });
  if (run.error && (run.error as NodeJS.ErrnoException).code === 'ENOENT') throw Error('BLOCKED: cargo isn\'t on this machine');
  const error = run.error ? `cargo could not run: ${run.error.message}` : run.status !== 0 ? `cargo build at the merge base ${sha} failed:\n${(run.stderr ?? '').slice(-3000)}` : '';
  const tmp = mkdtempSync(join(tmpdir(), 'deep-5989-base-'));
  made.push(tmp);
  const bin = join(tmp, 'deep-physics');
  if (error === '') copyFileSync(join(dir, 'target', 'debug', 'deep-physics'), bin);
  base = { bin, error };
  return base;
}
export function onBase(bin: string, calls: JsonObject[]): JsonObject[] {
  return physics(calls, { bin, where: 'the merge base' });
}
