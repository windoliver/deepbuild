import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';
import { BUILD_TIMEOUT, CARGO_ENV, REPO, TIMEOUT, isObject, show, type JsonObject, type JsonValue } from '../191/helpers.ts';
import { TARGET, cargoError } from '../2009/helpers.ts';

export { REPO, TIMEOUT, isObject, show, type JsonObject, type JsonValue };

export const CRITERIA = {
  velocity: '#3443.ec560f84',
  shape: '#3443.52f615ba',
  once: '#3443.6f36ec82',
  audit: '#3443.826335b8',
  flat: '#3443.115d5ec0',
  goldens: '#3443.a01a532a',
  budget: '#3443.56d96881',
} as const;

export const FEATURE = 'test-nan-plant';
export const STEPS = 60;
export const PLANTED_AT = 11;
export const VELOCITY_BODY = 'nan_velocity';
export const SHAPE_BODY = 'nan_shape';
export const SHAPE_USE = 1;
export const BYSTANDER = 'bystander';

export type FixtureName = 'velocity-3d' | 'shape-3d' | 'velocity-2d' | 'shape-2d';
export const FIXTURES: FixtureName[] = ['velocity-3d', 'shape-3d', 'velocity-2d', 'shape-2d'];

const HERE = dirname(fileURLToPath(import.meta.url));
const readJson = (path: string): JsonValue => JSON.parse(readFileSync(path, 'utf8')) as JsonValue;

export function worldOf(name: FixtureName): JsonObject {
  const doc = readJson(join(HERE, 'worlds', `${name}.json`));
  expect(isObject(doc), `worlds/${name}.json is a world document`).toBe(true);
  return doc as JsonObject;
}

export interface Golden { name: string; world: JsonObject; stepHashes: string[] }
export function goldenOnMain(issue: '2010' | '2012'): Golden {
  const file = readJson(join(REPO, 'docs', 'evidence', issue, 'golden-macos.json'));
  const world = isObject(file) ? file['world'] : undefined;
  const golden = isObject(file) ? file['golden'] : undefined;
  const hashes = isObject(golden) ? golden['step_hashes'] : undefined;
  expect(isObject(world) && Array.isArray(hashes) && hashes.every((h) => typeof h === 'string'), `docs/evidence/${issue}/golden-macos.json holds a world and its golden's step hashes`).toBe(true);
  return { name: `docs/evidence/${issue}/golden-macos.json`, world: world as JsonObject, stepHashes: hashes as string[] };
}

export const bake = (world: JsonObject, steps: number): JsonObject => ({ call: 'bake', world, steps });
export const audit = (world: JsonObject, steps: number): JsonObject => ({ call: 'audit', world, steps });

const PLANT_ARGS = ['build', '--locked', '-p', 'deep-physics-rapier', '--bin', 'deep-physics', '--features', FEATURE];
let plantDir = '';
let plantBuild: { bin: string; error: string } | undefined;

export function withPlant(): void {
  beforeAll(
    () => { try { plantBin(); } catch (e) { void e; } },
    // deadline: a first build of Rapier with the test feature on a shared machine
    BUILD_TIMEOUT,
  );
  afterAll(() => { if (plantDir) rmSync(plantDir, { recursive: true, force: true }); plantDir = ''; plantBuild = undefined; });
}

export function plantBin(): string {
  const manifest = readFileSync(join(REPO, 'crates', 'deep-physics-rapier', 'Cargo.toml'), 'utf8');
  const features = manifest.slice(Math.max(0, manifest.indexOf('\n[features]')));
  expect(new RegExp(`^${FEATURE}\\s*=`, 'm').test(features), `deep-physics-rapier declares the cargo feature ${FEATURE}, the test build (README: The test build)`).toBe(true);
  if (!plantBuild) {
    if (!plantDir) plantDir = mkdtempSync(join(tmpdir(), 'deep-3443-plant-'));
    const bin = join(plantDir, 'deep-physics-plant');
    const error = cargoError(PLANT_ARGS);
    if (error === '') copyFileSync(join(TARGET, 'debug', 'deep-physics'), bin);
    plantBuild = { bin, error };
  }
  expect(plantBuild.error, `deep-physics builds as the test build (cargo ${PLANT_ARGS.join(' ')})`).toBe('');
  return plantBuild.bin;
}

export function replies(status: number | null, stdout: string, stderr: string, calls: JsonObject[], what: string): JsonObject[] {
  expect(status, `${what} exits 0; stdout: ${stdout.slice(0, 800)}; stderr: ${stderr.slice(-1200)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one reply per call; stdout: ${stdout.slice(0, 800)}`).toBe(calls.length);
  return lines.map((l, i) => {
    const v = JSON.parse(l) as JsonValue;
    expect(isObject(v), `${what}: reply ${i} is an object: ${l.slice(0, 300)}`).toBe(true);
    return v as JsonObject;
  });
}

export function plant(calls: JsonObject[]): JsonObject[] {
  const what = `the test build's deep-physics (--features ${FEATURE})`;
  const run = spawnSync(plantBin(), [], {
    cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30,
    // deadline: turns a hung physics process into a failure
    timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL',
  });
  const code = (run.error as NodeJS.ErrnoException | undefined)?.code;
  expect(code === 'ETIMEDOUT' ? 'timed out' : '', `${what} finished in time`).toBe('');
  expect(run.error && code !== 'EPIPE' ? run.error.message : '', `${what} runs`).toBe('');
  return replies(run.status, run.stdout ?? '', run.stderr ?? '', calls, what);
}

export interface NanRow { step: number; a: string; a_use: number | null }

export function occurrencesOf(reply: JsonObject | undefined, what: string): JsonObject[] {
  expect(reply?.['ok'], `${what}: the bake answers ok: ${show(reply)}`).toBe(true);
  const rows = reply?.['occurrences'];
  expect(Array.isArray(rows), `${what}: the bake answers its occurrence list: ${show(rows)}`).toBe(true);
  return (rows as JsonValue[]).filter(isObject);
}

export function nanRows(reply: JsonObject | undefined, what: string): NanRow[] {
  return occurrencesOf(reply, what)
    .filter((r) => { const f = r['fault']; return r['kind'] === 'fault' && isObject(f) && f['kind'] === 'nan'; })
    .map((r) => ({ step: r['step'] as number, a: r['a'] as string, a_use: typeof r['a_use'] === 'number' ? r['a_use'] : null }));
}

export const said = (rows: NanRow[]): string => (rows.length === 0 ? 'none'
  : rows.map((r) => `step ${r.step} ${r.a}${r.a_use === null ? '' : ` shape use ${r.a_use}`}`).join(', '));

export function stepHashesOf(reply: JsonObject | undefined, what: string): string[] {
  expect(reply?.['ok'], `${what}: the bake answers ok: ${show(reply)}`).toBe(true);
  const hashes = reply?.['step_hashes'];
  expect(Array.isArray(hashes) && hashes.every((h) => typeof h === 'string' && /^[0-9a-f]{16}$/.test(h)), `${what}: the bake answers its step hashes, each a u64 as 16 hex: ${show(hashes)}`).toBe(true);
  return hashes as string[];
}

export function firstDifference(here: string[], there: string[], onHere: string, onThere: string, what: string): string[] {
  const at = [...Array(Math.max(here.length, there.length)).keys()].find((k) => here[k] !== there[k]);
  if (at === undefined) return [];
  return [`${what}: step ${at} hashes ${show(here[at])} ${onHere} and ${show(there[at])} ${onThere} (${here.length} and ${there.length} step hashes)`];
}

export const BUDGET_SCRIPT = join(REPO, 'scripts', 'physics-budget.mjs');
export function budgetReport(request: JsonObject): JsonObject {
  const what = 'node scripts/physics-budget.mjs';
  const r = spawnSync(process.execPath, [BUDGET_SCRIPT], {
    cwd: REPO, input: JSON.stringify(request), encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, ...CARGO_ENV },
    // deadline: the release build and twelve timed runs of a 240-step world
    timeout: 2 * TIMEOUT, killSignal: 'SIGKILL',
  });
  const code = (r.error as NodeJS.ErrnoException | undefined)?.code;
  expect(code === 'ETIMEDOUT' ? 'timed out' : '', `${what} finished in time`).toBe('');
  expect(r.status, `${what} exits 0; stdout: ${(r.stdout ?? '').slice(0, 600)}; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l.trim() !== '');
  expect(lines.length, `${what} writes one report line: ${(r.stdout ?? '').slice(0, 600)}`).toBe(1);
  const report = JSON.parse(lines[0]!) as JsonValue;
  expect(isObject(report) && report['ok'] === true, `${what} ran the check: ${show(report)}`).toBe(true);
  return report as JsonObject;
}
