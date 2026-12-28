import { spawnSync } from 'node:child_process';
import {
  CARGO_ENV, G, REFERENCE, REPO, TIMEOUT, WASM32_SCRIPT, isObject, physicsBin, show,
  type JsonObject, type JsonValue,
} from '../191/helpers.ts';
import { differences, kitOf, statesOf, type KitRow, type State } from '../2308/helpers.ts';

export { REFERENCE, TIMEOUT, WASM32, kitCall, prebuild, show, type JsonObject } from '../191/helpers.ts';
export type { KitRow } from '../2308/helpers.ts';

export const AC = { 1: '#2242.7d5d17e5', 2: '#2242.f3f28650', 3: '#2242.75759b2a', 4: '#2242.87160903', 5: '#2242.6c73063d' } as const;

export type TestBackend = 'double_inertia' | 'no_friction' | 'angular_damping_005' | 'no_gyroscopic' | 'sensor_drops_sleepers';
export type Planted = 'inertia_ignored';
export interface Runner { backend?: TestBackend; planted?: Planted }
export interface Asked { what: string; problem: string; replies: JsonObject[] }

function runOn(bin: string, args: string[], calls: JsonObject[], what: string, env?: NodeJS.ProcessEnv): Asked {
  const run = spawnSync(bin, args, { cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL', ...(env ? { env } : {}) });
  const code = (run.error as NodeJS.ErrnoException | undefined)?.code;
  const no = (problem: string): Asked => ({ what, problem, replies: [] });
  if (code === 'ETIMEDOUT') throw Error(`INCONCLUSIVE: ${what} didn't finish within ${(TIMEOUT - 300_000) / 60_000} minutes`);
  if (run.error && code !== 'EPIPE') throw Error(`BLOCKED: ${what} couldn't be run: ${run.error.message}`);
  const stdout = run.stdout ?? '';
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
const kitWorld = (parts: JsonObject): JsonObject => ({
  kind: 'physics.world@1', dimensions: 3, step_rate: RATE, substeps: 4, gravity: [0, -G, 0], mode: 'dynamic',
  capacity: { bodies: 32, shapes: 32, joints: 4, contacts: 128, particles: 0 },
  ...parts,
});
const material = (friction: number): JsonObject => ({ friction, restitution: 0, density: 1000 });
const uses = (shape: string, sensor = false): JsonObject[] => [{ shape, contact_material: 'm', ...(sensor ? { sensor: true } : {}) }];

export const SLOPE_DEG = 30;
const TH = (SLOPE_DEG * Math.PI) / 180;
const NORMAL = [Math.sin(TH), Math.cos(TH)] as const;
export const RADIUS = 0.25;
export const ROLL_STEPS = 2 * RATE;
export const BALL = 'ball';
export const ROLLER = 'roller';
const SPHERE_MASS = 1000 * (4 / 3) * Math.PI * RADIUS ** 3;
export const HOOP_INERTIA = SPHERE_MASS * RADIUS ** 2;

function slopeWorld(id: string, shape: JsonObject, extra: JsonObject): JsonObject {
  return kitWorld({
    contact_materials: { m: material(0.6) },
    shapes: { ramp: { kind: 'box', half: [20, 0.1, 2] }, [id]: shape },
    bodies: {
      ramp: { kind: 'static', shapes: uses('ramp'), pose: { pos: [-0.1 * NORMAL[0], -0.1 * NORMAL[1], 0], rot: [0, 0, -SLOPE_DEG] } },
      [id]: { kind: 'dynamic', shapes: uses(id), pose: { pos: [RADIUS * NORMAL[0], RADIUS * NORMAL[1], 0], ...(id === ROLLER ? { rot: [90, 0, 0] } : {}) }, sleep: false, ...extra },
    },
  });
}

const rolled = (k: number): number => 0.5 * (1 / (1 + k)) * G * Math.sin(TH) * (ROLL_STEPS / RATE) ** 2;

export type Unit = 'relative' | 'm' | 'deg' | 'steps';
export interface Fixture { name: string; body: string; world: JsonObject; steps: number; answer: number; tolerance: [Unit, number] }

export const ROLL_SPHERE: Fixture = { name: 'roll_sphere', body: BALL, steps: ROLL_STEPS, world: slopeWorld(BALL, { kind: 'sphere', radius: RADIUS }, {}), answer: rolled(2 / 5), tolerance: ['relative', 0.01] };
export const ROLL_CYLINDER: Fixture = { name: 'roll_cylinder', body: ROLLER, steps: ROLL_STEPS, world: slopeWorld(ROLLER, { kind: 'cylinder', radius: RADIUS, half_height: 0.25 }, {}), answer: rolled(1 / 2), tolerance: ['relative', 0.05] };
export const ROLL_HOOP: Fixture = { name: 'roll_hoop_inertia', body: BALL, steps: ROLL_STEPS, world: slopeWorld(BALL, { kind: 'sphere', radius: RADIUS }, { inertia: [HOOP_INERTIA, HOOP_INERTIA, HOOP_INERTIA] }), answer: rolled(1), tolerance: ['relative', 0.01] };

export const SPIN_STEPS = 10 * RATE;
export const SPUN = 'spun';
export const SPIN_MASS = 60;
export const SPIN_HALF: Vec3 = [0.5, 1.0, 1.5];
export const SPIN_INERTIA: Vec3 = [
  (SPIN_MASS * (SPIN_HALF[1] ** 2 + SPIN_HALF[2] ** 2)) / 3,
  (SPIN_MASS * (SPIN_HALF[0] ** 2 + SPIN_HALF[2] ** 2)) / 3,
  (SPIN_MASS * (SPIN_HALF[0] ** 2 + SPIN_HALF[1] ** 2)) / 3,
];
export const TUMBLE: Vec3 = [90, 180, 45];
const spinWorld = (angular: Vec3): JsonObject => kitWorld({
  contact_materials: { m: material(0.5) },
  shapes: { [SPUN]: { kind: 'box', half: SPIN_HALF } },
  bodies: { [SPUN]: { kind: 'dynamic', shapes: uses(SPUN), pose: { pos: [0, 5, 0] }, sleep: false, mass: SPIN_MASS, gravity_scale: 0, damping: { linear: 0, angular: 0 }, velocity: { linear: [0, 0, 0], angular: angular } } },
});
const DEG = Math.PI / 180;
const momentumAtRest = Math.hypot(...SPIN_INERTIA.map((i, k) => i * TUMBLE[k]! * DEG));

export const SPIN_AXIS: Fixture = { name: 'spin_long_axis', body: SPUN, steps: SPIN_STEPS, world: spinWorld([0, 0, 180]), answer: 180, tolerance: ['relative', 0.001] };
export const TUMBLE_SIZE: Fixture = { name: 'spin_tumble_size', body: SPUN, steps: SPIN_STEPS, world: spinWorld(TUMBLE), answer: momentumAtRest, tolerance: ['relative', 0.005] };
export const TUMBLE_TURN: Fixture = { name: 'spin_tumble_turn', body: SPUN, steps: SPIN_STEPS, world: spinWorld(TUMBLE), answer: 0, tolerance: ['deg', 1] };

export const CRATE = 'crate';
export const PLATE = 'plate';
export const SLEEPS_STEPS = 5 * RATE;
export const SENSOR_STEPS = 7 * RATE;
export const SENSOR_REST: Fixture = {
  name: 'sensor_rest', body: CRATE, steps: SENSOR_STEPS, answer: 0, tolerance: ['steps', 0],
  world: kitWorld({
    contact_materials: { m: material(0.5) },
    shapes: { floor: { kind: 'box', half: [10, 0.1, 10] }, [CRATE]: { kind: 'box', half: [0.5, 0.5, 0.5] }, zone: { kind: 'box', half: [1.5, 1.5, 1.5] } },
    bodies: {
      floor: { kind: 'static', shapes: uses('floor'), pose: { pos: [0, -0.1, 0] } },
      [CRATE]: { kind: 'dynamic', shapes: uses(CRATE), pose: { pos: [0, 0.7, 0] }, sleep: true },
      [PLATE]: { kind: 'static', shapes: uses('zone', true), pose: { pos: [0, 1, 0] } },
    },
  }),
};

export const ALL: Fixture[] = [ROLL_SPHERE, ROLL_CYLINDER, ROLL_HOOP, SPIN_AXIS, TUMBLE_SIZE, TUMBLE_TURN, SENSOR_REST];

export const bakeOf = (f: Fixture): JsonObject => ({ call: 'bake', world: f.world, steps: f.steps });

export const room = (f: Fixture): number => (f.tolerance[0] === 'relative' ? f.tolerance[1] * Math.abs(f.answer) : f.tolerance[1]);
export const toleranceText = (f: Fixture): string => (f.tolerance[0] === 'relative' ? `${+(f.tolerance[1] * 100).toFixed(6)}%` : `${f.tolerance[1]} ${f.tolerance[0]}`);

export interface Read { failures: string[]; measured: number | null; step: number | null }
const unread = (why: string): Read => ({ failures: [why], measured: null, step: null });
const within = (f: Fixture, m: number): boolean => Math.abs(m - f.answer) <= room(f) + 1e-12;
const outside = (f: Fixture, m: number, step: number | null, what: string): string[] =>
  (within(f, m) ? [] : [`${f.name}: ${what}: it reads ${m}${step === null ? '' : ` after step ${step}`}, not ${f.answer} within ${toleranceText(f)}`]);

function travelRead(f: Fixture, reply: JsonObject, what: string): Read {
  const s = statesOf(reply, f.body, f.steps, what);
  if (typeof s === 'string') return unread(s);
  const [a, z] = [s[0]!.pos, s[f.steps]!.pos];
  const m = Math.hypot(z[0] - a[0], z[1] - a[1], z[2] - a[2]);
  return { failures: outside(f, m, f.steps, what), measured: m, step: f.steps };
}

const turnRate = (s: State): number => Math.hypot(...s.angular);
function farthest(f: Fixture, values: number[]): { m: number; step: number } {
  let best = { m: values[1]!, step: 1 };
  for (let k = 2; k < values.length; k += 1) if (Math.abs(values[k]! - f.answer) > Math.abs(best.m - f.answer)) best = { m: values[k]!, step: k };
  return best;
}
function rateRead(f: Fixture, reply: JsonObject, what: string): Read {
  const s = statesOf(reply, f.body, f.steps, what);
  if (typeof s === 'string') return unread(s);
  const { m, step } = farthest(f, s.map(turnRate));
  return { failures: outside(f, m, step, what), measured: m, step };
}

function rotate(q: readonly number[], v: readonly number[], inverse: boolean): Vec3 {
  const [x, y, z, w] = [q[0]!, q[1]!, q[2]!, inverse ? -q[3]! : q[3]!];
  const n = Math.hypot(x, y, z, w);
  const [qx, qy, qz, qw] = [x / n, y / n, z / n, w / n];
  const t = [2 * (qy * v[2]! - qz * v[1]!), 2 * (qz * v[0]! - qx * v[2]!), 2 * (qx * v[1]! - qy * v[0]!)];
  return [
    v[0]! + qw * t[0]! + (qy * t[2]! - qz * t[1]!),
    v[1]! + qw * t[1]! + (qz * t[0]! - qx * t[2]!),
    v[2]! + qw * t[2]! + (qx * t[1]! - qy * t[0]!),
  ];
}
export function momentumOf(s: State): Vec3 {
  const own = rotate(s.rot, s.angular.map((a) => a * DEG), true);
  return rotate(s.rot, own.map((w, k) => SPIN_INERTIA[k]! * w), false);
}
const angleBetween = (a: Vec3, b: Vec3): number =>
  Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b))))) / DEG;

function sizeRead(f: Fixture, reply: JsonObject, what: string): Read {
  const s = statesOf(reply, f.body, f.steps, what);
  if (typeof s === 'string') return unread(s);
  const { m, step } = farthest(f, s.map((x) => Math.hypot(...momentumOf(x))));
  return { failures: outside(f, m, step, what), measured: m, step };
}
function turnRead(f: Fixture, reply: JsonObject, what: string): Read {
  const s = statesOf(reply, f.body, f.steps, what);
  if (typeof s === 'string') return unread(s);
  const built = momentumOf(s[0]!);
  const { m, step } = farthest(f, s.map((x) => angleBetween(momentumOf(x), built)));
  return { failures: outside(f, m, step, what), measured: m, step };
}

export interface Occurrence { step: number; kind: string; a: string; b: string | null }
export function occurrencesOf(reply: JsonObject, what: string): Occurrence[] | string {
  if (reply['ok'] !== true || !Array.isArray(reply['occurrences'])) return `INCONCLUSIVE: ${what}: the bake lists no occurrences: ${show(reply).slice(0, 300)}`;
  return reply['occurrences'].filter(isObject).map((o) => ({ step: Number(o['step']), kind: String(o['kind']), a: String(o['a']), b: o['b'] === null || o['b'] === undefined ? null : String(o['b']) }));
}
const ofPair = (o: Occurrence, x: string, y: string): boolean => (o.a === x && o.b === y) || (o.a === y && o.b === x);
export interface SensorRead extends Read { enters: number[]; rest: number | null; exits: number[] }
export function sensorRead(reply: JsonObject, what: string): SensorRead {
  const f = SENSOR_REST;
  const rows = occurrencesOf(reply, what);
  if (typeof rows === 'string') return { ...unread(rows), enters: [], rest: null, exits: [] };
  const enters = rows.filter((o) => o.kind === 'sensor_enter' && ofPair(o, CRATE, PLATE)).map((o) => o.step);
  const exits = rows.filter((o) => o.kind === 'sensor_exit' && ofPair(o, CRATE, PLATE)).map((o) => o.step);
  const restRow = rows.find((o) => o.kind === 'rest' && (o.a === CRATE || o.b === CRATE));
  const rest = restRow ? restRow.step : null;
  const failures: string[] = [];
  if (enters.length !== 1) failures.push(`${f.name}: ${what}: ${enters.length} sensor_enter rows of ${CRATE} and ${PLATE} (steps ${show(enters)}), one expected`);
  if (rest === null) failures.push(`${f.name}: ${what}: ${CRATE} never writes rest in ${f.steps} steps`);
  else {
    if (enters.length > 0 && !(enters[0]! <= rest)) failures.push(`${f.name}: ${what}: ${CRATE} writes rest at step ${rest}, before its sensor_enter at step ${enters[0]}`);
    if (rest + SLEEPS_STEPS > f.steps) failures.push(`INCONCLUSIVE: ${f.name}: ${what}: ${CRATE} rests at step ${rest}, too late for the ${SLEEPS_STEPS} steps it sleeps to fit in the run's ${f.steps}`);
  }
  if (exits.length > 0) failures.push(`${f.name}: ${what}: ${CRATE} leaves ${PLATE} with sensor_exit at step ${exits[0]}${rest === null ? '' : `, its rest at step ${rest}`}`);
  return { failures, measured: exits.length, step: exits[0] ?? null, enters, rest, exits };
}

export function readOf(f: Fixture, reply: JsonObject, what: string): Read {
  if (f === SPIN_AXIS) return rateRead(f, reply, what);
  if (f === TUMBLE_SIZE) return sizeRead(f, reply, what);
  if (f === TUMBLE_TURN) return turnRead(f, reply, what);
  if (f === SENSOR_REST) return sensorRead(reply, what);
  return travelRead(f, reply, what);
}

const agrees = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));

export function dataFailures(data: JsonObject, f: Fixture): string[] {
  const out: string[] = [];
  const world = differences(data['world'], f.world);
  if (world.length) out.push(`${f.name}: the kit's world isn't this suite's (README: The fixtures); it differs at ${world.slice(0, 8).join('; ')}${world.length > 8 ? `; and ${world.length - 8} more` : ''}`);
  if (data['steps'] !== f.steps) out.push(`${f.name}: the kit runs it ${show(data['steps'])} steps, not ${f.steps}`);
  const answer = data['answer'];
  if (typeof answer !== 'number' || Math.abs(answer - f.answer) > 1e-9 * Math.max(1, Math.abs(f.answer))) out.push(`${f.name}: the kit's answer is ${show(answer)}, not ${f.answer}`);
  const t = isObject(data['tolerance']) ? data['tolerance'] : {};
  const [unit, value] = f.tolerance;
  if (Object.keys(t).length !== 1 || typeof t[unit] !== 'number' || Math.abs((t[unit] as number) - value) > 1e-12) out.push(`${f.name}: the kit's tolerance is ${show(data['tolerance'])}, not {"${unit}": ${value}}`);
  return out;
}

export function kitRead(fixtures: JsonObject, report: JsonObject, f: Fixture, on: string): { failures: string[]; row: KitRow | null; data: JsonObject | null } {
  const k = kitOf(fixtures, report, { name: f.name, world: f.world, steps: f.steps }, on);
  if (typeof k === 'string') return { failures: [k], row: null, data: null };
  return { failures: dataFailures(k.data, f), row: k.row, data: k.data };
}

export function passFailures(fixtures: JsonObject, report: JsonObject, baked: JsonObject, f: Fixture, on: string): { failures: string[]; row: KitRow | null; read: Read } {
  const read = readOf(f, baked, `${f.name} baked on ${on}`);
  const k = kitRead(fixtures, report, f, on);
  const out = [...k.failures, ...read.failures];
  const r = k.row;
  if (r) {
    if (r.result !== 'pass') out.push(`${f.name}: the kit's row on ${on} reads ${r.result}, not pass: ${r.what || show(r.raw).slice(0, 400)}`);
    if (r.backend !== REFERENCE) out.push(`${f.name}: the kit's row names backend ${r.backend}, not ${REFERENCE}`);
    if (read.measured === null) out.push(`INCONCLUSIVE: ${f.name}: this suite read nothing of the same world's bake to hold the row's ${show(r.measured)} to`);
    else if (r.measured === null || !agrees(r.measured, read.measured)) out.push(`${f.name}: the kit's row measures ${show(r.measured)}, where the same world baked on the same program reads ${read.measured}`);
  }
  return { failures: out, row: r, read };
}

export function failFailures(fixtures: JsonObject, report: JsonObject, f: Fixture, backend: string, on: string): { failures: string[]; row: KitRow | null } {
  const k = kitRead(fixtures, report, f, on);
  const r = k.row;
  if (!r) return { failures: k.failures, row: null };
  const out: string[] = [...k.failures];
  if (differences(r.answer, f.answer).length) out.push(`${f.name}: the kit's row lists the answer ${show(r.answer)}, not ${f.answer}`);
  if (r.result !== 'fail') out.push(`${f.name}: the kit's row on ${on} reads ${r.result}, not fail: ${r.what || show(r.raw).slice(0, 400)}`);
  if (r.backend !== backend) out.push(`${f.name}: the kit's row names backend ${r.backend}, not ${backend}`);
  if (!r.what.includes(f.name)) out.push(`${f.name}: the fail's text doesn't name the fixture: ${JSON.stringify(r.what)}`);
  return { failures: out, row: r };
}

export function namesFailures(row: KitRow, f: Fixture, names: string[]): string[] {
  return names.filter((n) => !row.what.includes(n)).map((n) => `${f.name}: the fail's text doesn't name ${JSON.stringify(n)}: ${JSON.stringify(row.what)}`);
}

export function readsNear(row: KitRow, f: Fixture, near: number, share: number): string[] {
  if (row.measured === null) return [`${f.name}: the kit's row lists no measured value: ${show(row.raw).slice(0, 400)}`];
  return Math.abs(row.measured - near) <= share * Math.abs(near) ? [] : [`${f.name}: the kit's row reads ${row.measured}, not ${near} within ${share * 100}%`];
}

export const shownMeasured = (m: number | null): string => (m === null ? 'nothing' : String(m));
