import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { importUrdf } from '../../../packages/jobs/import/urdf/urdf.mjs';
import { REPO, TIMEOUT, isObject, physicsBin, show, world, type JsonObject, type JsonValue } from '../191/helpers.ts';

export { prebuild, show, TIMEOUT, type JsonObject } from '../191/helpers.ts';

export const AC = {
  1: 'AC1 #4293.d8c7d379', 2: 'AC2 #4293.268e7de0', 3: 'AC3 #4293.10dc670f', 4: 'AC4 #4293.fb76422b', 5: 'AC5 #4293.7d7c9ce3',
} as const;

export const INERTIA_SCALE = 'physics.inertia_scale';
export const WITHIN = 0.01;
export const AXES = ['x', 'y', 'z'] as const;
export type Axis = (typeof AXES)[number];
export type Planted = 'inertia_scale_above_zero_only' | 'inertia_scale_own_centre';
export const ABOVE_ZERO_ONLY: Planted = 'inertia_scale_above_zero_only';
export const OWN_CENTRE: Planted = 'inertia_scale_own_centre';
export const BAKE_STEPS = 240;

const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
export const fixtureBytes = (name: string): Buffer => readFileSync(join(FIXTURES, name));
export const BASE_RECORD = join(FIXTURES, 'base-unchanged.json');

export interface Asked { what: string; problem: string; replies: JsonObject[] }

export function ask(calls: JsonObject[], planted?: Planted): Asked {
  const args = planted ? ['--planted', planted] : [];
  const what = `deep-physics ${args.join(' ')}`.trim();
  const run = spawnSync(physicsBin('shipped'), args, { cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL' });
  const code = (run.error as NodeJS.ErrnoException | undefined)?.code;
  if (code === 'ETIMEDOUT') throw Error(`INCONCLUSIVE: ${what} didn't finish in time`);
  if (run.error && code !== 'EPIPE') throw Error(`BLOCKED: ${what} couldn't be run: ${run.error.message}`);
  const stdout = run.stdout ?? '';
  const no = (problem: string): Asked => ({ what, problem, replies: [] });
  if (run.status !== 0) return no(`${what} exits ${String(run.status)}, not 0; stdout: ${stdout.trim().slice(0, 400)}; stderr: ${(run.stderr ?? '').trim().slice(-400)}`);
  const lines = stdout.split('\n').filter((l) => l !== '');
  if (lines.length !== calls.length) return no(`${what} wrote ${lines.length} replies to ${calls.length} calls`);
  const replies = lines.map((l) => JSON.parse(l) as JsonValue).filter(isObject);
  if (replies.length !== calls.length) return no(`${what} wrote a reply that isn't an object: ${stdout.slice(0, 400)}`);
  return { what, problem: '', replies };
}

export const check = (w: JsonObject): JsonObject => ({ call: 'check', world: w });
export const bake = (w: JsonObject): JsonObject => ({ call: 'bake', world: w, steps: BAKE_STEPS });

const materials = (friction: number): JsonObject => ({ contact_materials: { m: { friction, restitution: 0, density: 1000 } } });
const use = (shape: string): JsonObject => ({ shape, contact_material: 'm' });

export const BODY = 'b';
export const cylinder = (radius: number, halfHeight: number): JsonObject => ({ kind: 'cylinder', radius, half_height: halfHeight });
export const sphere = (radius: number): JsonObject => ({ kind: 'sphere', radius });
export const box = (half: number[]): JsonObject => ({ kind: 'box', half });

export function oneBodyWorld(shape: JsonObject, mass: number, inertia?: number[]): JsonObject {
  const body: JsonObject = { kind: 'dynamic', shapes: [use('s')], pose: { pos: [0, 1, 0] }, mass };
  if (inertia) body['inertia'] = inertia;
  return world({ ...materials(0.5), gravity: [0, 0, 0], shapes: { s: shape }, bodies: { [BODY]: body } });
}

const SLOPE_DEG = 10;
export const BALL = 'ball';
export function ballOnSlopeWorld(inertia?: number[]): JsonObject {
  const half = (SLOPE_DEG * Math.PI) / 360;
  const tilt = (SLOPE_DEG * Math.PI) / 180;
  const ball: JsonObject = { kind: 'dynamic', shapes: [use('ball')], pose: { pos: [0.2 * Math.sin(tilt), 0.2 * Math.cos(tilt), 0] }, mass: 1 };
  if (inertia) ball['inertia'] = inertia;
  return world({
    ...materials(0.8),
    shapes: { ball: sphere(0.1), slope: box([5, 0.1, 1]) },
    bodies: { slope: { kind: 'static', shapes: [use('slope')], pose: { pos: [0, 0, 0], rot: [0, 0, -Math.sin(half), Math.cos(half)] } }, [BALL]: ball },
  });
}

export const COMPOUND = { radius: 0.1, needle: [0.001, 0.5, 0.001], mass: 1, centre: [0, 0.49, 0] };

export function compoundMomentsAbout(centre: number[]): number[] {
  const { radius, needle, mass } = COMPOUND;
  const ballVolume = (4 / 3) * Math.PI * radius ** 3;
  const needleVolume = 8 * needle[0]! * needle[1]! * needle[2]!;
  const ballMass = (mass * ballVolume) / (ballVolume + needleVolume);
  const needleMass = mass - ballMass;
  const [a, b, c] = needle.map((h) => 2 * h) as [number, number, number];
  const ball = 0.4 * ballMass * radius ** 2;
  const own = [ball + (needleMass * (b * b + c * c)) / 12, ball + (needleMass * (a * a + c * c)) / 12, ball + (needleMass * (a * a + b * b)) / 12];
  const [x, y, z] = centre as [number, number, number];
  return [own[0]! + mass * (y * y + z * z), own[1]! + mass * (x * x + z * z), own[2]! + mass * (x * x + y * y)];
}

export function compoundWorld(): JsonObject {
  const inertia = compoundMomentsAbout(COMPOUND.centre);
  return world({
    ...materials(0.5), gravity: [0, 0, 0],
    shapes: { ball: sphere(COMPOUND.radius), needle: box(COMPOUND.needle) },
    bodies: { [BODY]: { kind: 'dynamic', shapes: [use('ball'), use('needle')], pose: { pos: [0, 1, 0] }, mass: COMPOUND.mass, centre_of_mass: COMPOUND.centre, inertia } },
  });
}

const issuesOf = (holder: JsonObject): JsonObject[] => (Array.isArray(holder['issues']) ? holder['issues'].filter(isObject) : []);
export const inertiaWarnings = (holder: JsonObject): JsonObject[] => issuesOf(holder).filter((i) => i['code'] === INERTIA_SCALE);

export function refusalFailures(reply: JsonObject, what: string): string[] {
  const refused = issuesOf(reply).filter((i) => i['severity'] !== 'warning');
  return refused.length ? [`${what}: the check refuses the world: ${show(refused).slice(0, 600)}`] : [];
}

const names = (issue: JsonObject, body: string): boolean =>
  issue['body'] === body || (Array.isArray(issue['ids']) && issue['ids'].includes(body)) || (typeof issue['path'] === 'string' && issue['path'].split('/').includes(body));
const axisOf = (issue: JsonObject): Axis | undefined => {
  const a = issue['axis'];
  if (typeof a === 'number') return AXES[a];
  return AXES.find((x) => x === a);
};
const near = (x: number, want: number): boolean => Math.abs(x - want) <= Math.abs(want) * WITHIN;
const numbersIn = (issue: JsonObject): number[] => Object.values(issue).flatMap((v) => (typeof v === 'number' ? [v] : isObject(v) ? Object.values(v).filter((n): n is number => typeof n === 'number') : []));

export interface Expected { axis: Axis; written: number; shapes?: number; ratio: number }

export function warningFailures(holder: JsonObject, body: string, expected: Expected[], what: string): string[] {
  const out: string[] = [];
  const mine = inertiaWarnings(holder).filter((w) => names(w, body));
  if (mine.length !== expected.length) out.push(`${what}: ${INERTIA_SCALE} is raised ${mine.length} times naming body ${body}, not ${expected.length}; the issues: ${show(holder['issues'] ?? null).slice(0, 900)}`);
  for (const e of expected) {
    const w = mine.find((x) => axisOf(x) === e.axis);
    if (!w) { out.push(`${what}: no ${INERTIA_SCALE} names body ${body} and axis ${e.axis}`); continue; }
    if (w['severity'] !== 'warning') out.push(`${what}: the ${e.axis} issue is of severity ${show(w['severity'] ?? null)}, not warning`);
    const ratio = w['ratio'];
    if (typeof ratio !== 'number' || !near(ratio, e.ratio)) out.push(`${what}: the ${e.axis} issue's ratio reads ${show(ratio ?? null)}, not ${e.ratio} within 1%`);
    const nums = numbersIn(w);
    if (!nums.some((n) => near(n, e.written))) out.push(`${what}: the ${e.axis} issue holds no written moment of ${e.written} kg m² within 1%: ${show(w).slice(0, 500)}`);
    if (e.shapes !== undefined && !nums.some((n) => near(n, e.shapes!))) out.push(`${what}: the ${e.axis} issue holds no shapes' moment of ${e.shapes} kg m² within 1%: ${show(w).slice(0, 500)}`);
  }
  return out;
}

export function quietFailures(holder: JsonObject, what: string): string[] {
  const raised = inertiaWarnings(holder);
  return raised.length ? [`${what}: ${INERTIA_SCALE} is raised ${raised.length} times: ${show(raised).slice(0, 900)}`] : [];
}

export const sameRatio = (written: number, ratio: number): Expected[] => AXES.map((axis) => ({ axis, written, ratio }));

export interface Converted { report: JsonObject; world: JsonObject }
export function convert(name: string): Converted | string {
  const out = importUrdf({ from: 'urdf' }, fixtureBytes(name));
  if (out.refused !== undefined) return `the import refuses ${name}: ${out.refused}`;
  const document = JSON.parse(String(out.document)) as JsonObject;
  const worlds = isObject(document['worlds']) ? Object.values(document['worlds']).filter(isObject) : [];
  if (worlds.length !== 1) return `the import of ${name} holds ${worlds.length} worlds, not one`;
  return { report: JSON.parse(String(out.report)) as JsonObject, world: worlds[0]! };
}

export interface BaseRecord { [world: string]: { issues: JsonValue; step_hashes: JsonValue; bodies_sha256: string } }
export const bodiesSha256 = (baked: JsonObject): string => createHash('sha256').update(JSON.stringify(baked['bodies'] ?? null)).digest('hex');
export function baseRecord(): BaseRecord | string {
  if (!existsSync(BASE_RECORD)) return `INCONCLUSIVE: no record of the merge base's replies at ${BASE_RECORD}`;
  return JSON.parse(readFileSync(BASE_RECORD, 'utf8')) as BaseRecord;
}

export function unchangedFailures(name: string, checked: JsonObject, baked: JsonObject, record: BaseRecord): string[] {
  const base = record[name];
  if (!base) return [`${name}: the base record holds no entry`];
  const out: string[] = [];
  if (JSON.stringify(checked['issues'] ?? null) !== JSON.stringify(base.issues)) out.push(`${name}: the check's issues read ${show(checked['issues'] ?? null).slice(0, 500)}, not the merge base's ${show(base.issues).slice(0, 500)}`);
  if (JSON.stringify(baked['step_hashes'] ?? null) !== JSON.stringify(base.step_hashes)) out.push(`${name}: the bake's step hashes differ from the merge base's`);
  if (bodiesSha256(baked) !== base.bodies_sha256) out.push(`${name}: the bake's body states differ from the merge base's`);
  return out;
}
