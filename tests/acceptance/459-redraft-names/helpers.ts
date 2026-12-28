import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, onTestFinished } from 'vitest';
import { arr, blocked, isObject, obj, show, type JsonObject, type JsonValue } from '../458/suite/helpers.ts';

export { arr, blocked, isObject, obj, show, type JsonObject, type JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = realpathSync(join(HERE, '..', '..', '..'));
const SUITE_SCRIPT = join(REPO, 'scripts', 'parity-suite.mjs');
const STUB = join(HERE, 'fixtures', 'stub-renderer.mjs');
export const TIMEOUT = 3_000_000;

export const AC = {
  4: 'AC4 #459.0b42435a',
  5: 'AC5 #459.fe53bb18',
  7: 'AC7 #459.c07210fc',
  13: 'AC13 #459.d3e9d2f0',
  14: 'AC14 #459.39a66bf6',
  15: 'AC15 #459.0d5d1595',
  16: 'AC16 #459.3ee74a7a',
} as const;

export const SEVEN = ['white-room', 'metal-rough-grid', 'textured-maps', 'cutout-shadow', 'emissive-blocker', 'instanced-override', 'large-scene'].map((slug) => `parity/oracle/${slug}.scene`);
export const POINT_SUN = 'parity/oracle/light-point-sun.scene';
export const SPOT = 'parity/oracle/light-spot.scene';
export const RECT = 'parity/oracle/light-rect.scene';
export const LIGHT_FIXTURES = [POINT_SUN, SPOT, RECT];
export const WHITE_ROOM = 'parity/oracle/white-room.scene';
export const FORMULAS = ['exposure', 'agx', 'ltc-edge', 'cascade', 'lod-error', 'cubicspline', 'atmosphere', 'neutral'];

export const commitId = (n: number): string => createHash('sha1').update(`#459 redraft names commit ${n}`).digest('hex');
export const NOW = '2026-12-01T09:00:00Z';

const cleanEnv = (home: string): NodeJS.ProcessEnv => ({
  ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'))),
  HOME: home,
});
const described = (r: SpawnSyncReturns<string>): string =>
  `exit ${r.status}${r.signal ? ` (${r.signal})` : ''}${r.error ? ` (${r.error.message})` : ''}\nstdout: ${(r.stdout ?? '').slice(-3000)}\nstderr: ${(r.stderr ?? '').slice(-3000)}`;

function lastLineOf(r: SpawnSyncReturns<string>, what: string): JsonObject {
  let parsed: JsonValue | undefined;
  try {
    parsed = JSON.parse((r.stdout ?? '').trim().split('\n').at(-1) ?? '') as JsonValue;
  } catch {
    parsed = undefined;
  }
  expect(isObject(parsed), `${what} prints one JSON object as its last line; ${described(r)}`).toBe(true);
  return parsed as JsonObject;
}
function suiteScript(args: readonly string[], home: string): SpawnSyncReturns<string> {
  expect(existsSync(SUITE_SCRIPT), 'scripts/parity-suite.mjs is missing').toBe(true);
  return spawnSync(process.execPath, [SUITE_SCRIPT, ...args], { cwd: REPO, env: cleanEnv(home), encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: TIMEOUT });
}

export function shippedSuite(): JsonObject {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'deep-459-names-list-')));
  onTestFinished(() => rmSync(home, { recursive: true, force: true }));
  return lastLineOf(suiteScript(['list'], home), 'parity-suite.mjs list');
}
export function shippedFixture(shipped: JsonObject, name: string): JsonObject {
  const found = arr(shipped['fixtures'], 'the shipped suite\'s fixtures').find((f) => isObject(f) && f['name'] === name);
  expect(found, `the shipped suite (parity-suite.mjs list) lists the fixture ${name}`).toBeDefined();
  return found as JsonObject;
}
export function shippedOracleLane(shipped: JsonObject): JsonObject {
  return obj(obj(shipped['lanes'], 'the shipped suite\'s lanes')['oracle'], 'the shipped suite\'s lanes.oracle');
}

export function documentOf(fixture: JsonObject): JsonObject {
  const path = String(fixture['document']);
  const full = isAbsolute(path) ? path : join(REPO, path);
  expect(existsSync(full), `${String(fixture['name'])}'s document ${path} exists`).toBe(true);
  return obj(JSON.parse(readFileSync(full, 'utf8')) as JsonValue, `${String(fixture['name'])}'s document`);
}

let deepShowBuilt = false;
export function buildDeepShow(): void {
  if (deepShowBuilt) return;
  const r = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', 'build', '--locked', '-p', 'deep-show'], { cwd: REPO, env: cleanEnv(process.env.HOME ?? ''), encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: TIMEOUT });
  if (r.status !== 0) blocked(`deep-show, which our tone map and the quick lane run in, didn't build under scripts/lease: ${described(r)}`);
  deepShowBuilt = true;
}

export interface Behavior {
  falloff?: 'inverse_square' | 'inverse_distance';
  spot?: 'sphere_flux' | 'cone_flux' | 'sphere_flux_as_cone_flux';
  area?: 'power_kept' | 'radiance_kept';
  radiance_from_size?: [number, number];
  copy_ours?: boolean;
}
export interface ToolStub { kind: 'outside' | 'reference'; version?: string; runnerVersion?: string; behavior?: Behavior }
export interface OracleWorld { dir: string; suite: string; store: string; home: string }
export interface At { commit: string; now?: string; planted?: string }

function layStub(path: string, plan: JsonObject): void {
  writeFileSync(path, `#!${process.execPath}\n${readFileSync(STUB, 'utf8')}`);
  chmodSync(path, 0o755);
  writeFileSync(`${path}.plan.json`, JSON.stringify(plan));
}

export function oracleWorld(shipped: JsonObject, fixtures: readonly JsonObject[], tools: Record<string, ToolStub>, extra: JsonObject = {}): OracleWorld {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-459-names-')));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const w: OracleWorld = { dir, suite: join(dir, 'suite.json'), store: join(dir, 'store'), home: join(dir, 'home') };
  for (const sub of ['store', 'home', 'stubs']) mkdirSync(join(dir, sub));
  const known = Object.fromEntries(fixtures.map((f) => [String(f['name']), { document: documentOf(f), probes: (f['probes'] ?? []) as JsonValue }]));
  const ours = join(dir, 'stubs', 'ours.mjs');
  layStub(ours, { side: 'ours', tool: { name: 'ours-stub', version: '1' }, runner: { version: '1' }, falloff: 'inverse_square', spot: 'sphere_flux', area: 'power_kept', fixtures: known });
  const toolEntries = Object.entries(tools).map(([name, stub]) => {
    const path = join(dir, 'stubs', `${name}.mjs`);
    const behavior = { falloff: 'inverse_square', spot: 'cone_flux', area: 'power_kept', ...stub.behavior };
    layStub(path, { side: 'tool', tool: { name: `${name}-stub`, version: stub.version ?? '1.0' }, runner: { version: stub.runnerVersion ?? '1.0' }, ...behavior, fixtures: known } as JsonObject);
    return [name, { runner: path, kind: stub.kind }];
  });
  const lane = shippedOracleLane(shipped);
  writeFileSync(w.suite, JSON.stringify({
    lanes: { oracle: { runner: lane['runner'], ours: [ours], tools: Object.fromEntries(toolEntries) } },
    fixtures,
    waivers: [],
    expected_failures: [],
    ...extra,
  }, null, 2));
  return w;
}

export function writeQuickSuite(w: OracleWorld, shipped: JsonObject, fixtures: readonly JsonObject[], extra: JsonObject = {}): void {
  const quick = obj(obj(shipped['lanes'], 'the shipped suite\'s lanes')['quick'], 'the shipped suite\'s lanes.quick');
  writeFileSync(w.suite, JSON.stringify({ lanes: { quick }, fixtures, waivers: [], expected_failures: [], ...extra }, null, 2));
}
export function quickWorld(shipped: JsonObject, fixtures: readonly JsonObject[]): OracleWorld {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-459-names-quick-')));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const w: OracleWorld = { dir, suite: join(dir, 'suite.json'), store: join(dir, 'store'), home: join(dir, 'home') };
  for (const sub of ['store', 'home']) mkdirSync(join(dir, sub));
  writeQuickSuite(w, shipped, fixtures);
  return w;
}

const where = (w: OracleWorld, at: At): string[] => ['--suite', w.suite, '--store', w.store, '--commit', at.commit, '--now', at.now ?? NOW, ...(at.planted ? ['--planted', at.planted] : [])];
export function runLane(w: OracleWorld, lane: 'oracle' | 'quick', at: At): JsonObject {
  const record = lastLineOf(suiteScript(['run', lane, ...where(w, at)], w.home), `parity-suite.mjs run ${lane}${at.planted ? ` --planted ${at.planted}` : ''}`);
  arr(record['rows'], `the ${lane} lane's record's rows`);
  return record;
}
export function releaseReport(w: OracleWorld, at: At): JsonObject {
  return lastLineOf(suiteScript(['report', ...where(w, at)], w.home), 'parity-suite.mjs report');
}

export function rowOf(record: JsonObject, fixture: string): JsonObject {
  const row = arr(record['rows'], 'rows').find((r) => isObject(r) && r['fixture'] === fixture);
  return obj(row, `the row of ${fixture} in the ${String(record['lane'])} lane's record (${show(record['rows'], 600)})`);
}
export function entryOf(report: JsonObject, fixture: string): JsonObject {
  const entry = arr(report['fixtures'], 'the report\'s fixtures').find((f) => isObject(f) && f['fixture'] === fixture);
  return obj(entry, `the report's entry for ${fixture}`);
}
export function toolSide(row: JsonObject, tool: string): JsonObject {
  const oracle = obj(row['oracle'], `${String(row['fixture'])}'s row's oracle field`);
  return obj(obj(oracle['tools'], `${String(row['fixture'])}'s oracle.tools`)[tool], `${String(row['fixture'])}'s oracle.tools.${tool}`);
}
export function oursSide(row: JsonObject): JsonObject {
  return obj(obj(row['oracle'], `${String(row['fixture'])}'s row's oracle field`)['ours'], `${String(row['fixture'])}'s oracle.ours`);
}
export function probeOf(side: JsonObject, name: string): JsonObject {
  const probe = arr(side['probes'], 'a side\'s probes').find((p) => isObject(p) && p['name'] === name);
  return obj(probe, `the probe ${name} (${show(side['probes'], 600)})`);
}
export function shippedProbe(fixture: JsonObject, name: string): JsonObject {
  const probe = arr(fixture['probes'], `${String(fixture['name'])}'s probes`).find((p) => isObject(p) && p['name'] === name);
  return obj(probe, `${String(fixture['name'])}'s shipped probe ${name}`);
}

export const near = (actual: JsonValue | undefined, expected: number, relative: number): boolean =>
  typeof actual === 'number' && Math.abs(actual - expected) <= relative * Math.abs(expected);
export const namesDistance = (reason: string, distance: number): boolean => new RegExp(`(?<![\\d.])${String(distance).replace('.', '\\.')}(?:\\.0+)?(?![\\d.])`).test(reason);

export function forTool(fixture: JsonObject, tool: string): JsonObject {
  return { ...fixture, tools: [tool] };
}
