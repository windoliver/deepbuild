import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { REFERENCE, REPO, TIMEOUT, arr, isObject, mergeBase, mergeBasePhysics, num, obj, physicsBin, show, wasm32, type JsonObject, type JsonValue, type PhysicsBuild } from '../191/helpers.ts';

export { REFERENCE, TIMEOUT, WASM32, caught, named, none, prebuild, show, type JsonObject } from '../191/helpers.ts';

export const AC = {
  1: '#4292.e5a54dcc', 2: '#4292.78222261', 3: '#4292.daaae486', 4: '#4292.00fabc7a', 5: '#4292.e92e1eea', 6: '#4292.00fe60ca',
} as const;

export type TestBackend = 'stall_as_cap' | 'slope_scales_with_inertia' | 'no_stall_motors';
export const STALL_AS_CAP: TestBackend = 'stall_as_cap';
export const SLOPE_BY_INERTIA: TestBackend = 'slope_scales_with_inertia';
export const NO_STALL: TestBackend = 'no_stall_motors';
export const STALL_CAP = 'stall_motors';
export const NATIVE = 'aarch64-apple-darwin';

export const RATE = 120;
export const G = 9.81;
export const NO_LOAD = 1200;
export const STALL_TORQUE = 0.8;
export const RADIUS = 0.2;
export const MASS = 5;
export const INERTIA = 0.4 * MASS * RADIUS * RADIUS;
export const TAU = 2.094;
export const HEAVY_TAU = 4.189;
export const AT_TAU = 0.632 * NO_LOAD;
export const SETTLED = 12;
export const HEAVY_SETTLED = 24;
export const LIFT_TARGET = 2;
export const STALL_FORCE = 40;
export const WEIGHTS = [1, 2, 3] as const;
export const LIFT_SPEEDS = [1.51, 1.019, 0.529] as const;
export const SINKS = 5;
export const TODAY_LIFT = 1.219;
export const MOST_POWER = 20.0;
export const LIFT_SECONDS = 3;
export const AXLE = 'axle';
export const LIFT = 'lift';
export const SPEED = 'speed';
export const POWER = 'power';

export const stallMotor = (extra: JsonObject = {}): JsonObject => ({ mode: 'velocity', target: NO_LOAD, stall_torque: STALL_TORQUE, ...extra });
export const capMotor = (): JsonObject => ({ mode: 'velocity', target: NO_LOAD, max_torque: STALL_TORQUE });
export const liftMotor = (extra: JsonObject = {}): JsonObject => ({ mode: 'velocity', target: LIFT_TARGET, stall_force: STALL_FORCE, ...extra });
export const liftCapMotor = (): JsonObject => ({ mode: 'velocity', target: LIFT_TARGET, max_force: STALL_FORCE });

const base = (gravity: number, parts: JsonObject): JsonObject => ({
  kind: 'physics.world@1', dimensions: 3, step_rate: RATE, substeps: 4, gravity: [0, -gravity, 0], mode: 'dynamic',
  capacity: { bodies: 4, shapes: 4, joints: 4, contacts: 16, particles: 0 },
  contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 } },
  ...parts,
});

export function ballWorld(motor: JsonObject, scale = 1): JsonObject {
  const i = INERTIA * scale;
  return base(0, {
    shapes: { ball: { kind: 'sphere', radius: RADIUS } },
    bodies: { ball: { kind: 'dynamic', shapes: [{ shape: 'ball', contact_material: 'm' }], pose: { pos: [0, 0, 0] }, mass: MASS * scale, inertia: [i, i, i], damping: { linear: 0, angular: 0 }, sleep: false } },
    joints: { [AXLE]: { kind: 'hinge', a: 'world', b: 'ball', frame_a: { anchor: [0, 0, 0], axis: [0, 1, 0] }, frame_b: { anchor: [0, 0, 0], axis: [0, 1, 0] }, motor } },
    outputs: { [SPEED]: { from: AXLE, read: 'joint_velocity' } },
  });
}

export function liftWorld(mass: number, motor: JsonObject, power = false): JsonObject {
  const reads = { m: { from: 'weight', read: 'mass' }, v: { from: LIFT, read: 'joint_velocity' } };
  return base(G, {
    shapes: { weight: { kind: 'box', half: [0.1, 0.1, 0.1] } },
    bodies: { weight: { kind: 'dynamic', shapes: [{ shape: 'weight', contact_material: 'm' }], pose: { pos: [0, 2, 0] }, mass, damping: { linear: 0, angular: 0 }, sleep: false } },
    joints: { [LIFT]: { kind: 'slider', a: 'world', b: 'weight', frame_a: { anchor: [0, 2, 0], axis: [0, 1, 0] }, frame_b: { anchor: [0, 0, 0], axis: [0, 1, 0] }, motor } },
    outputs: { [SPEED]: { from: LIFT, read: 'joint_velocity' }, ...(power ? { [POWER]: { expr: `m * ${G} * v`, reads } } : {}) },
  });
}

export interface Fixture { name: string; answer: number; writes: string }
export const SPIN_UP: Fixture = { name: 'stall_motor_spin_up', answer: AT_TAU, writes: 'stall_torque' };
export const NO_LOAD_SPEED: Fixture = { name: 'stall_motor_no_load', answer: NO_LOAD, writes: 'stall_torque' };
export const LIFTS: Fixture[] = WEIGHTS.map((m, i) => ({ name: `stall_lift_${m}kg`, answer: LIFT_SPEEDS[i]!, writes: 'stall_force' }));
export const HEAVY_SPIN_UP: Fixture = { name: 'stall_motor_heavy_spin_up', answer: AT_TAU, writes: 'stall_torque' };
export const HEAVY_NO_LOAD: Fixture = { name: 'stall_motor_heavy_no_load', answer: NO_LOAD, writes: 'stall_torque' };
export const FIXTURES: Fixture[] = [SPIN_UP, NO_LOAD_SPEED, ...LIFTS, HEAVY_SPIN_UP, HEAVY_NO_LOAD];
export const TOLERANCE = 0.01;

export interface Runner { backend?: TestBackend; build?: PhysicsBuild }

export function ask(calls: JsonObject[], r: Runner = {}): JsonObject[] {
  const args = r.backend ? ['--backend', r.backend] : [];
  const what = `deep-physics ${args.join(' ')}`.trim();
  const bin = physicsBin(r.build ?? (r.backend ? 'test' : 'release'));
  const limit = TIMEOUT - 300_000;
  const run = spawnSync(bin, args, { cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: limit, killSignal: 'SIGKILL' }); // deadline: bounds a hung physics run so it fails instead of stalling the folder
  const code = (run.error as NodeJS.ErrnoException | undefined)?.code;
  expect(code === 'ETIMEDOUT' ? 'timed out' : '', `${what} finished in time`).toBe('');
  if (run.error && code !== 'EPIPE') throw Error(`${what}: ${run.error.message}`);
  const stdout = run.stdout ?? '';
  expect(run.status, `${what} exits 0; stdout: ${stdout.slice(0, 1000)}; stderr: ${(run.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one reply per call`).toBe(calls.length);
  return lines.map((l, i) => obj(JSON.parse(l) as JsonValue, `${what}: reply ${i}`));
}

export const bake = (world: JsonObject, seconds: number, extra: JsonObject = {}): JsonObject => ({ call: 'bake', world, steps: Math.round(seconds * RATE), frame_rate: `${RATE}/1`, ...extra });
export const checkOf = (world: JsonObject): JsonObject => ({ call: 'check', world });

export function seriesOf(reply: JsonObject, id: string, seconds: number, what: string): number[] {
  const steps = Math.round(seconds * RATE);
  expect(reply['ok'], `${what} is baked, not refused: ${show(reply)}`).toBe(true);
  const series = obj(obj(reply['outputs'], `${what}: outputs`)['series'], `${what}: outputs.series`);
  const s = arr(series[id], `${what}: outputs.series.${id}`);
  expect(s.length, `${what}: outputs.series.${id} holds one sample before the first step and one after each of ${steps} steps`).toBe(steps + 1);
  return s.map((v, k) => num(Array.isArray(v) && v.length === 1 ? v[0] : v, `${what}: outputs.series.${id}[${k}]`));
}

export const sampleAt = (t: number): number => Math.round(t * RATE);
export const fmt = (x: number): string => (Number.isFinite(x) ? Number(x.toPrecision(6)).toString() : String(x));
export const within = (x: number, want: number, tol: number): boolean => Math.abs(x - want) <= Math.abs(want) * tol;

export function readingFailures(fixture: string, got: number, want: number, tol: number, unit: string, t: number): string[] {
  return within(got, want, tol) ? [] : [`fixture ${fixture}: output ${SPEED} reads ${fmt(got)} ${unit} at ${fmt(t)} s, not ${fmt(want)} ${unit} within ${tol * 100}%`];
}

export function readOf(failures: string[], fixture: string): number | null {
  const line = failures.find((f) => f.includes(`fixture ${fixture}:`));
  const m = line === undefined ? null : / reads (-?\d+(?:\.\d+)?(?:e[+-]?\d+)?) /i.exec(line);
  return m ? Number(m[1]) : null;
}

export function firstCrossing(speeds: number[], level: number): number | null {
  const k = speeds.findIndex((v) => v >= level);
  return k < 0 ? null : k / RATE;
}

export interface SpinUp { failures: string[]; speeds: number[] }

export function spinUpFailures(reply: JsonObject, rise: Fixture, settled: Fixture, tau: number, until: number, what: string): SpinUp {
  const speeds = seriesOf(reply, SPEED, until, what);
  return {
    speeds,
    failures: [
      ...readingFailures(rise.name, speeds[sampleAt(tau)]!, rise.answer, TOLERANCE, 'deg/s', tau),
      ...readingFailures(settled.name, speeds[sampleAt(until)]!, settled.answer, TOLERANCE, 'deg/s', until),
    ],
  };
}

export function thirdSecond(speeds: number[]): number[] {
  return speeds.slice(sampleAt(LIFT_SECONDS - 1) + 1, sampleAt(LIFT_SECONDS) + 1);
}

export function liftFailures(reply: JsonObject, f: Fixture, mass: number): string[] {
  const third = thirdSecond(seriesOf(reply, SPEED, LIFT_SECONDS, `the ${mass} kg weight`));
  let worst = 0;
  third.forEach((v, k) => { if (Math.abs(v - f.answer) > Math.abs(third[worst]! - f.answer)) worst = k; });
  const t = (sampleAt(LIFT_SECONDS - 1) + 1 + worst) / RATE;
  return readingFailures(f.name, third[worst]!, f.answer, TOLERANCE, 'm/s', t);
}

export const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

export interface Issue { code: string; path: string; severity: string; what: string }

export function issuesOf(reply: JsonObject, what: string): Issue[] {
  expect(reply['ok'], `${what}: the check answers {ok: true, issues}: ${show(reply)}`).toBe(true);
  return arr(reply['issues'], `${what}: issues`).filter(isObject).map((i) => ({ code: String(i['code']), path: String(i['path']), severity: String(i['severity']), what: String(i['what']) }));
}

export const errors = (issues: Issue[]): Issue[] => issues.filter((i) => i.severity === 'error');
export const told = (issues: Issue[]): string => issues.map((i) => `${i.code} at ${i.path}: ${i.what}`).join('; ') || 'none';

export interface KitRow { fixture: string; result: string; measured: number | null; backend: string; what: string }

export function rowsOf(report: JsonObject, what: string): KitRow[] {
  return arr(report['results'], `${what}: results`).filter(isObject).map((r) => ({
    fixture: String(r['fixture']), result: String(r['result']), measured: typeof r['measured'] === 'number' ? r['measured'] : null,
    backend: String(r['backend']), what: String(r['what'] ?? ''),
  }));
}

export function kitFailures(fixtures: JsonObject, report: JsonObject, target: string, on: string): string[] {
  const out: string[] = [];
  const data = arr(fixtures['fixtures'], `${on}: behavior_fixtures`).filter(isObject);
  const rows = rowsOf(report, `${on}: behavior_kit`);
  if (report['target'] !== target) out.push(`${on}: the kit's report names target ${show(report['target'])}, not ${target}`);
  for (const f of FIXTURES) {
    const held = data.filter((d) => d['name'] === f.name);
    if (held.length !== 1) { out.push(`${on}: the kit's data holds ${f.name} ${held.length} times, not once`); continue; }
    const d = held[0]!;
    const answer = d['answer'];
    if (typeof answer !== 'number' || !within(answer, f.answer, 0.002)) out.push(`${on}: ${f.name}'s answer is ${show(answer)}, not ${f.answer}`);
    const t = isObject(d['tolerance']) ? d['tolerance'] : {};
    if (Object.keys(t).length !== 1 || t['relative'] !== TOLERANCE) out.push(`${on}: ${f.name}'s tolerance is ${show(d['tolerance'])}, not {"relative": ${TOLERANCE}}`);
    if (!JSON.stringify(d['world']).includes(`"${f.writes}"`)) out.push(`${on}: ${f.name}'s world writes no ${f.writes}`);
    const row = rows.filter((r) => r.fixture === f.name);
    if (row.length !== 1) { out.push(`${on}: the kit's report has ${row.length} rows for ${f.name}, not one`); continue; }
    const r = row[0]!;
    if (r.result !== 'pass') out.push(`${on}: ${f.name} reads ${r.result}, not pass: ${r.what}`);
    if (r.backend !== REFERENCE) out.push(`${on}: ${f.name}'s row names backend ${r.backend}, not ${REFERENCE}`);
    if (r.measured === null || !within(r.measured, f.answer, TOLERANCE)) out.push(`${on}: ${f.name} measures ${show(r.measured)}, not ${f.answer} within 1%`);
  }
  return out;
}

export const kitCalls = (): JsonObject[] => [{ call: 'behavior_fixtures' }, { call: 'behavior_kit' }];
export const onWasm32 = (calls: JsonObject[]): JsonObject[] => wasm32(calls);

export const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

export interface Baked { problem: string; key: string; digest: string; hashes: string[] }

export function bakeRecord(bin: string, world: JsonObject, seconds: number, what: string): Baked {
  const store = mkdtempSync(join(tmpdir(), 'deep-4292-'));
  try {
    const run = spawnSync(bin, [], { cwd: REPO, input: `${JSON.stringify(bake(world, seconds, { store }))}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL' }); // deadline: bounds a hung bake so it fails instead of stalling the folder
    const line = (run.stdout ?? '').split('\n').find((l) => l !== '') ?? '';
    if (run.status !== 0 || line === '') return { problem: `${what}: exits ${String(run.status)}: ${(run.stderr ?? '').slice(-800)}`, key: '', digest: '', hashes: [] };
    const reply = JSON.parse(line) as JsonValue;
    if (!isObject(reply) || reply['ok'] !== true) return { problem: `${what}: the bake is refused: ${show(reply)}`, key: '', digest: '', hashes: [] };
    const key = String(reply['key']);
    const hashes = Array.isArray(reply['step_hashes']) ? reply['step_hashes'].map(String) : [];
    return { problem: '', key, digest: sha256(readFileSync(join(store, `${key}.json`))), hashes };
  } finally {
    rmSync(store, { recursive: true, force: true });
  }
}

export function mergeBaseBin(dir: string): { bin: string; error: string; sha: string } {
  const sha = mergeBase();
  const bin = join(dir, 'deep-physics-base');
  return { bin, error: mergeBasePhysics(sha, bin), sha };
}

export const releaseBin = (): string => physicsBin('release');
