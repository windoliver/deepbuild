import { spawnSync } from 'node:child_process';
import {
  CARGO_ENV, G, REFERENCE, REPO, TIMEOUT, WASM32_SCRIPT, isObject, physicsBin, show,
  type JsonObject, type JsonValue,
} from '../191/helpers.ts';
import { errorsOf, names } from '../1931/helpers.ts';
import { differences, kitOf, statesOf, type KitRow } from '../2308/helpers.ts';

export { REFERENCE, TIMEOUT, WASM32, kitCall, prebuild, show, type JsonObject } from '../191/helpers.ts';
export { acceptedFailures, fixturesOf, manifestOf, unsteppedFailures } from '../1931/helpers.ts';
export { hashesOf, sameFailures, type KitRow } from '../2308/helpers.ts';

export const AC = {
  1: '#6008.de382fa1', 2: '#6008.19a0c657', 3: '#6008.5bfd8486', 4: '#6008.14eac382', 5: '#6008.5164f8e2', 6: '#6008.0d13a897',
} as const;

export type Planted =
  | 'spin_lift_v_cross_w' | 'spin_lift_force_held' | 'spin_lift_v_squared' | 'spin_lift_pushes_along_v'
  | 'kit_without_spin_lift_fixtures';
export type TestBackend = 'claims_spin_lift';
export const CROSSED: Planted = 'spin_lift_v_cross_w';
export const HELD: Planted = 'spin_lift_force_held';
export const SQUARED: Planted = 'spin_lift_v_squared';
export const ALONG_V: Planted = 'spin_lift_pushes_along_v';
export const KIT_WITHOUT: Planted = 'kit_without_spin_lift_fixtures';
export const CLAIMS: TestBackend = 'claims_spin_lift';

export interface Runner { planted?: Planted; backend?: TestBackend }
export interface Asked { what: string; problem: string; replies: JsonObject[] }

function runOn(bin: string, args: string[], calls: JsonObject[], what: string, env?: NodeJS.ProcessEnv): Asked {
  const run = spawnSync(bin, args, { cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL', ...(env ? { env } : {}) });
  const code = (run.error as NodeJS.ErrnoException | undefined)?.code;
  const no = (problem: string): Asked => ({ what, problem, replies: [] });
  if (code === 'ETIMEDOUT') throw Error(`INCONCLUSIVE: ${what} didn't finish within ${(TIMEOUT - 300_000) / 60_000} minutes`);
  if (run.error && code !== 'EPIPE') throw Error(`BLOCKED: ${what} couldn't be run: ${run.error.message}`);
  const stdout = run.stdout ?? '';
  if (run.status !== 0 && /cargo rustc for \S+ failed/.test(run.stderr ?? '')) throw Error(`BLOCKED: ${what} has no build to run: ${(run.stderr ?? '').trim().slice(-600)}`);
  if (run.status !== 0) return no(`${what} exits ${String(run.status)}, not 0; stdout: ${stdout.trim().slice(0, 600)}; stderr: ${(run.stderr ?? '').trim().slice(-600)}`);
  const lines = stdout.split('\n').filter((l) => l !== '');
  if (lines.length !== calls.length) return no(`${what} wrote ${lines.length} replies to ${calls.length} calls; stdout: ${stdout.slice(0, 600)}`);
  const replies: JsonObject[] = [];
  for (const [i, line] of lines.entries()) {
    let v: JsonValue;
    try { v = JSON.parse(line) as JsonValue; } catch { return no(`${what}: reply ${i} isn't JSON: ${line.slice(0, 300)}`); }
    if (!isObject(v)) return no(`${what}: reply ${i} isn't an object: ${line.slice(0, 300)}`);
    replies.push(v);
  }
  return { what, problem: '', replies };
}

export function ask(calls: JsonObject[], r: Runner = {}): Asked {
  const args = [...(r.backend ? ['--backend', r.backend] : []), ...(r.planted ? ['--planted', r.planted] : [])];
  return runOn(physicsBin(r.backend ? 'test' : 'release'), args, calls, `deep-physics ${args.join(' ')}`.trim());
}

export function askWasm32(calls: JsonObject[]): Asked {
  return runOn(process.execPath, [WASM32_SCRIPT], calls, 'deep-physics on wasm32 (node scripts/physics-wasm32.mjs)', { ...process.env, ...CARGO_ENV });
}

type Vec3 = [number, number, number];
const RATE = 120;
export const MASS = 0.43;
export const SPEED = 25;
export const SLOW = 12.5;
export const SPIN = 2880;
export const HALF_SPIN = SPIN / 2;
export const COEFFICIENT = 0.003;
export const QUADRATIC = 0.0015;
export const DOWNRANGE = 20;
export const CURL_STEPS = 5 * RATE;
export const FLOAT_STEPS = 2 * RATE;
export const WITHIN = 0.01;
export const SPEED_WITHIN = 0.001;
export const HEIGHT_WITHIN = 0.01;
export const ALONG_WITHIN = 0.005;

const radians = (deg: number): number => (deg * Math.PI) / 180;
export const radiusAt = (speed: number, spin: number): number => (MASS * speed) / (COEFFICIENT * radians(spin));
export const sideAt = (radius: number): number => radius - Math.sqrt(radius ** 2 - DOWNRANGE ** 2);
export const FLOAT_SPEED = (G * MASS) / (COEFFICIENT * radians(SPIN));
export const FLOAT_ALONG = FLOAT_SPEED * (FLOAT_STEPS / RATE);

export const BALL = 'ball';
export const LIFT = 'lift';
export const DRAG = 'drag';
export const LAW = 'spin_lift';

const kitWorld = (parts: JsonObject): JsonObject => ({
  kind: 'physics.world@1', dimensions: 3, step_rate: RATE, substeps: 4, gravity: [0, -G, 0], mode: 'dynamic',
  capacity: { bodies: 32, shapes: 32, joints: 4, contacts: 128, particles: 0 },
  contact_materials: { m: { friction: 0, restitution: 0, density: 1000 } },
  ...parts,
});
const use = (shape: string): JsonObject[] => [{ shape, contact_material: 'm' }];
const spinLift = (coefficient: number, on: string): JsonObject => ({ kind: { [LAW]: { coefficient } }, applies_to: [on] });

function ballWorld(linear: Vec3, angular: Vec3, flight: JsonObject, forces: JsonObject): JsonObject {
  return kitWorld({
    shapes: { [BALL]: { kind: 'sphere', radius: 0.11 } },
    bodies: { [BALL]: { kind: 'dynamic', shapes: use(BALL), pose: { pos: [0, 0, 0] }, sleep: false, mass: MASS, ...flight, velocity: { linear, angular } } },
    forces,
  });
}

export const curlWorld = (speed = SPEED, spin = SPIN): JsonObject =>
  ballWorld([speed, 0, 0], [0, spin, 0], { gravity_scale: 0 }, { [LIFT]: spinLift(COEFFICIENT, BALL) });
export const floatWorld = (): JsonObject =>
  ballWorld([FLOAT_SPEED, 0, 0], [0, 0, SPIN], {}, { [LIFT]: spinLift(COEFFICIENT, BALL) });
export const draggedWorld = (lifted: boolean): JsonObject =>
  ballWorld([SPEED, 0, 0], [0, 0, 0], { gravity_scale: 0 }, {
    [DRAG]: { kind: { drag: { quadratic: QUADRATIC } }, applies_to: [BALL] },
    ...(lifted ? { [LIFT]: spinLift(COEFFICIENT, BALL) } : {}),
  });

export const CRATE = 'crate';
export const PILL = 'pill';
export const CART = 'cart';
export const WALKER = 'walker';
export function refusalWorld(on: string, coefficient = COEFFICIENT): JsonObject {
  return kitWorld({
    shapes: {
      [BALL]: { kind: 'sphere', radius: 0.11 }, cube: { kind: 'box', half: [0.2, 0.2, 0.2] }, rod: { kind: 'capsule', radius: 0.1, half_height: 0.3 },
      hull: { kind: 'sphere', radius: 0.5 }, torso: { kind: 'capsule', radius: 0.3, half_height: 0.6 },
    },
    bodies: {
      [BALL]: { kind: 'dynamic', shapes: use(BALL), pose: { pos: [0, 1, 0] }, mass: MASS },
      [CRATE]: { kind: 'dynamic', shapes: use('cube'), pose: { pos: [2, 1, 0] }, mass: 1 },
      [PILL]: { kind: 'dynamic', shapes: use('rod'), pose: { pos: [4, 1, 0] }, mass: 1 },
      [CART]: {
        kind: 'vehicle', shapes: use('hull'), pose: { pos: [6, 1, 0] }, mass: 100,
        vehicle: { wheels: { front: { at: [0, -0.5, 0], radius: 0.2, suspension: { rest: 0.3, travel: 0.1, hz: 2 } } } },
      },
      [WALKER]: { kind: 'character', shapes: use('torso'), pose: { pos: [8, 1.5, 0] } },
    },
    forces: { [LIFT]: spinLift(coefficient, on) },
  });
}

export const check = (w: JsonObject): JsonObject => ({ call: 'check', world: w });
export const bake = (w: JsonObject, steps: number): JsonObject => ({ call: 'bake', world: w, steps, read: [BALL] });

const sub = (a: readonly number[], b: readonly number[]): Vec3 => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const norm = (a: readonly number[]): number => Math.hypot(a[0]!, a[1]!, a[2]!);
const cross = (a: readonly number[], b: readonly number[]): Vec3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const circleThrough = (a: Vec3, b: Vec3, c: Vec3): number => (norm(sub(b, a)) * norm(sub(c, a)) * norm(sub(c, b))) / (2 * norm(cross(sub(b, a), sub(c, a))));

export interface Curl { radius: number; speed: number; speedStep: number; side: number | null }
export function curlOf(reply: JsonObject, launch: number, what: string): Curl | string {
  const s = statesOf(reply, BALL, CURL_STEPS, what);
  if (typeof s === 'string') return s;
  const speeds = s.map((x) => norm(x.linear));
  let speedStep = 0;
  for (const [k, v] of speeds.entries()) if (Math.abs(v - launch) > Math.abs(speeds[speedStep]! - launch)) speedStep = k;
  let side: number | null = null;
  for (let k = 1; k < s.length && side === null; k += 1) {
    const [a, b] = [s[k - 1]!.pos, s[k]!.pos];
    if (a[0] < DOWNRANGE && b[0] >= DOWNRANGE) side = a[2] + ((DOWNRANGE - a[0]) / (b[0] - a[0])) * (b[2] - a[2]);
  }
  return { radius: circleThrough(s[0]!.pos, s[CURL_STEPS / 2]!.pos, s[CURL_STEPS]!.pos), speed: speeds[speedStep]!, speedStep, side };
}

export interface Due { speed: number; radius: number; side?: number }
export function curlFailures(name: string, c: Curl, due: Due): string[] {
  const out: string[] = [];
  if (!(Math.abs(c.speed - due.speed) <= SPEED_WITHIN * due.speed)) out.push(`${name}: at step ${c.speedStep} the ball's speed is ${c.speed.toFixed(4)} m/s, not ${due.speed} m/s within 0.1%`);
  if (!(Math.abs(c.radius - due.radius) <= WITHIN * due.radius)) out.push(`${name}: the ball circles at a radius of ${c.radius.toFixed(2)} m, not ${due.radius.toFixed(2)} m within 1%`);
  if (due.side === undefined) return out;
  if (c.side === null) out.push(`${name}: the ball never reaches ${DOWNRANGE} m along +X in 5 s`);
  else if (c.side > 0) out.push(`${name}: at ${DOWNRANGE} m along +X the ball is ${c.side.toFixed(3)} m toward +Z, on the +Z side, where ${due.side.toFixed(3)} m toward −Z is due`);
  else if (!(Math.abs(-c.side - due.side) <= WITHIN * due.side)) out.push(`${name}: at ${DOWNRANGE} m along +X the ball is ${(-c.side).toFixed(3)} m toward −Z, not ${due.side.toFixed(3)} m within 1%`);
  return out;
}

export interface Float { far: number; farStep: number; out: number | null; along: number }
export function floatOf(reply: JsonObject, what: string): Float | string {
  const s = statesOf(reply, BALL, FLOAT_STEPS, what);
  if (typeof s === 'string') return s;
  const heights = s.map((x) => x.pos[1] - s[0]!.pos[1]);
  let farStep = 1;
  for (let k = 2; k < heights.length; k += 1) if (Math.abs(heights[k]!) > Math.abs(heights[farStep]!)) farStep = k;
  const out = heights.findIndex((h, k) => k > 0 && Math.abs(h) > HEIGHT_WITHIN);
  return { far: heights[farStep]!, farStep, out: out < 0 ? null : out, along: s[FLOAT_STEPS]!.pos[0] - s[0]!.pos[0] };
}

export function floatFailures(name: string, f: Float): string[] {
  const out: string[] = [];
  if (f.out !== null) out.push(`${name}: at step ${f.out} the ball's height is ${(f.far < 0 ? '' : '+')}${f.far.toFixed(4)} m from its launch height at its farthest (step ${f.farStep}), outside 1 cm from step ${f.out}`);
  if (!(Math.abs(f.along - FLOAT_ALONG) <= ALONG_WITHIN * FLOAT_ALONG)) out.push(`${name}: after 2 s the ball is ${f.along.toFixed(3)} m along +X, not ${FLOAT_ALONG.toFixed(2)} m within 0.5%`);
  return out;
}

export interface Fixture { name: string; world: JsonObject; steps: number; answer: number; tolerance: [string, number] }
export const CURL: Fixture = { name: 'curl', world: curlWorld(), steps: CURL_STEPS, answer: radiusAt(SPEED, SPIN), tolerance: ['relative', WITHIN] };
export const FLOAT: Fixture = { name: 'float', world: floatWorld(), steps: FLOAT_STEPS, answer: 0, tolerance: ['m', HEIGHT_WITHIN] };
export const FIXTURES = [CURL, FLOAT];
export const bakeOf = (f: Fixture): JsonObject => bake(f.world, f.steps);

export interface Read { failures: string[]; measured: number | null; extra: Record<string, number | null> }
export function readOf(f: Fixture, reply: JsonObject, what: string): Read {
  if (f === CURL) {
    const c = curlOf(reply, SPEED, what);
    if (typeof c === 'string') return { failures: [c], measured: null, extra: {} };
    return { failures: curlFailures(f.name, c, { speed: SPEED, radius: f.answer, side: sideAt(f.answer) }), measured: c.radius, extra: { speed: c.speed, side: c.side } };
  }
  const r = floatOf(reply, what);
  if (typeof r === 'string') return { failures: [r], measured: null, extra: {} };
  return { failures: floatFailures(f.name, r), measured: r.far, extra: { along: r.along, step: r.out } };
}

const agrees = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
const near = (x: JsonValue | undefined, due: number, share: number): boolean => typeof x === 'number' && Math.abs(x - due) <= share * Math.abs(due);

function dataFailures(data: JsonObject, f: Fixture): string[] {
  const out: string[] = [];
  const world = differences(data['world'], f.world);
  if (world.length) out.push(`${f.name}: the kit's world isn't this suite's (README: The fixtures); it differs at ${world.slice(0, 8).join('; ')}`);
  if (data['steps'] !== f.steps) out.push(`${f.name}: the kit runs it ${show(data['steps'])} steps, not ${f.steps}`);
  const answer = data['answer'];
  if (typeof answer !== 'number' || Math.abs(answer - f.answer) > 1e-9 * Math.max(1, Math.abs(f.answer))) out.push(`${f.name}: the kit's answer is ${show(answer)}, not ${f.answer}`);
  const t = isObject(data['tolerance']) ? data['tolerance'] : {};
  const [unit, value] = f.tolerance;
  if (Object.keys(t).length !== 1 || t[unit] !== value) out.push(`${f.name}: the kit's tolerance is ${show(data['tolerance'])}, not {"${unit}": ${value}}`);
  if (!Array.isArray(data['caps']) || !data['caps'].includes(LAW)) out.push(`${f.name}: the kit's caps ${show(data['caps'])} don't name ${LAW}`);
  return out;
}

export function kitRowOf(fixtures: JsonObject, report: JsonObject, f: Fixture, on: string): { failures: string[]; row: KitRow | null } {
  const k = kitOf(fixtures, report, { name: f.name, world: f.world, steps: f.steps }, on);
  if (typeof k === 'string') return { failures: [k], row: null };
  const out = dataFailures(k.data, f);
  if (differences(k.row.answer, k.data['answer']).length || differences(k.row.tolerance, k.data['tolerance']).length) out.push(`${f.name}: the row's answer and tolerance, ${show(k.row.answer)} and ${show(k.row.tolerance)}, aren't the kit's data's`);
  return { failures: out, row: k.row };
}

export function passFailures(fixtures: JsonObject, report: JsonObject, baked: JsonObject, f: Fixture, backend: string, on: string): { failures: string[]; row: KitRow | null; read: Read } {
  const read = readOf(f, baked, `${f.name} baked on ${on}`);
  const k = kitRowOf(fixtures, report, f, on);
  const out = [...k.failures, ...read.failures];
  const r = k.row;
  if (!r) return { failures: out, row: null, read };
  if (r.result !== 'pass') out.push(`${f.name}: the kit's row on ${on} reads ${r.result}, not pass: ${r.what || show(r.raw).slice(0, 400)}`);
  if (r.backend !== backend) out.push(`${f.name}: the kit's row names backend ${r.backend}, not ${backend}`);
  if (read.measured === null) out.push(`INCONCLUSIVE: ${f.name}: this suite read nothing of the same world's bake to hold the row's ${show(r.measured)} to`);
  else if (r.measured === null || !agrees(r.measured, read.measured)) out.push(`${f.name}: the kit's row measures ${show(r.measured)}, where the same world baked on the same program reads ${read.measured}`);
  if (f === CURL) {
    if (!near(r.raw['speed'], SPEED, SPEED_WITHIN)) out.push(`${f.name}: the row's speed is ${show(r.raw['speed'])}, not ${SPEED} m/s within 0.1%`);
    if (!near(r.raw['side'], -sideAt(f.answer), WITHIN)) out.push(`${f.name}: the row's side is ${show(r.raw['side'])}, not ${(-sideAt(f.answer)).toFixed(3)} m within 1%`);
  } else if (!near(r.raw['along'], FLOAT_ALONG, ALONG_WITHIN)) out.push(`${f.name}: the row's along is ${show(r.raw['along'])}, not ${FLOAT_ALONG.toFixed(2)} m within 0.5%`);
  return { failures: out, row: r, read };
}

export function failFailures(fixtures: JsonObject, report: JsonObject, f: Fixture, on: string): { failures: string[]; row: KitRow | null } {
  const k = kitRowOf(fixtures, report, f, on);
  const r = k.row;
  if (!r) return k;
  const out = [...k.failures];
  if (r.result !== 'fail') out.push(`${f.name}: the kit's row on ${on} reads ${r.result}, not fail: ${r.what || show(r.raw).slice(0, 400)}`);
  if (r.backend !== REFERENCE || !r.what.includes(REFERENCE) || !r.what.includes(f.name)) out.push(`${f.name}: the fail doesn't name the backend ${REFERENCE} and the fixture: ${JSON.stringify(r.what)}`);
  return { failures: out, row: r };
}

export function refusedNamingFailures(reply: JsonObject, name: string, what: string): string[] {
  const errors = errorsOf(reply, what);
  if (typeof errors === 'string') return [errors];
  if (errors.length === 0) return [`${what} isn't refused at check: ${show(reply['issues']).slice(0, 400)}`];
  return errors.some((i) => names(i, name) || i['actual'] === name) ? [] : [`${what} is refused, but no error names ${name}: ${show(errors.map((i) => ({ code: i['code'] ?? null, path: i['path'] ?? null, ids: i['ids'] ?? null, what: i['what'] ?? null })))}`];
}
