import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, onTestFinished } from 'vitest';
import { arr, blocked, isObject, obj, show, type JsonObject, type JsonValue } from '../458/suite/helpers.ts';

export { arr, blocked, inconclusive, isObject, obj, rowOf, show } from '../458/suite/helpers.ts';
export type { JsonObject, JsonValue } from '../458/suite/helpers.ts';

function dropGitEnvironment(): void {
  for (const key of Object.keys(process.env)) if (key.startsWith('GIT_')) delete process.env[key];
}
dropGitEnvironment();

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = realpathSync(join(HERE, '..', '..', '..'));
const SUITE_SCRIPT = join(REPO, 'scripts', 'parity-suite.mjs');
const SHIPPED = join(REPO, 'scripts', 'parity-suite.json');
const STUB = join(HERE, 'fixtures', 'stub-importer.cjs');
export const TIMEOUT = 3_600_000;

export const AC = {
  1: 'AC1 #141.502aba90',
  2: 'AC2 #141.18f4164e',
  3: 'AC3 #141.b5cc0543',
  4: 'AC4 #141.c3e8b7b7',
  5: 'AC5 #141.c06eb4a4',
  6: 'AC6 #141.b1f07482',
  7: 'AC7 #141.a22fa43d',
  8: 'AC8 #141.08bb963d',
  9: 'AC9 #141.2c69bd27',
} as const;

export const SKIN = 'parity/io/skin-import-hierarchy.scene';
export const SETTINGS = 'parity/io/import-settings.scene';
export const CLIPS = ['cubic', 'linear', 'step'];
export const PER_ANIMATION = ['key_optimization', 'key_compression'];
export const SIDECAR: JsonObject = {
  bake_fps: 30, trimming: false, remove_unchanging_tracks: false, root_scale: 1, apply_root_scale: true, bones_kept_as_nodes: true,
  name_suffixes: true, node_type_suffixes: true, generate_lods: false, key_optimization: false, key_compression: false,
};
export const GLOBAL_OPTIONS = Object.keys(SIDECAR).filter((key) => !PER_ANIMATION.includes(key));

export interface Plan {
  name?: string;
  version?: string;
  runner?: string;
  force?: JsonObject;
  extra_options?: string[];
  off_grid?: number;
  interpolation?: string;
  ignores_reset?: boolean;
}
export const FAITHFUL: Plan = { name: 'stub importer', version: '1.0', runner: '1.0' };

export interface World { dir: string; suite: string; store: string; home: string; importer: string }

export const readJson = (path: string): JsonObject => obj(JSON.parse(readFileSync(path, 'utf8')) as JsonValue, path);
export const reasonOf = (value: JsonObject): string => String(value['reason'] ?? '');
export const verdictOf = (value: JsonObject): string => String(value['verdict'] ?? '');
export const said = (value: JsonObject): string => show({ verdict: value['verdict'] ?? null, reason: value['reason'] ?? null, comparisons: value['comparisons'] ?? null }, 2500);
export function numbers(value: JsonValue | undefined, what: string): number[] {
  return arr(value, what).map((n) => {
    expect(typeof n, `${what} holds numbers, got ${show(n, 200)}`).toBe('number');
    return n as number;
  });
}
export const onGrid = (t: number, fps: number): boolean => Math.round(t * fps) / fps === t;

export function shippedSuite(): JsonObject {
  return readJson(SHIPPED);
}
export function shippedLane(): JsonObject {
  const lanes = obj(shippedSuite()['lanes'], "scripts/parity-suite.json's lanes");
  expect(isObject(lanes['import']), `scripts/parity-suite.json has no lanes.import: the checkout has no import lane (its lanes: ${Object.keys(lanes).join(', ')})`).toBe(true);
  return lanes['import'] as JsonObject;
}
export function shippedImportFixtures(): JsonObject[] {
  const fixtures = arr(shippedSuite()['fixtures'], 'the shipped fixtures').filter((f): f is JsonObject => isObject(f) && Array.isArray(f['lanes']) && f['lanes'].includes('import'));
  const names = fixtures.map((f) => String(f['name']));
  expect(names, `scripts/parity-suite.json lists ${SKIN} and ${SETTINGS} in the import lane; it lists ${JSON.stringify(names)}`).toEqual(expect.arrayContaining([SKIN, SETTINGS]));
  return fixtures;
}
export function shippedFixture(name: string): JsonObject {
  const found = arr(shippedSuite()['fixtures'], 'the shipped fixtures').find((f) => isObject(f) && f['name'] === name);
  expect(isObject(found), `scripts/parity-suite.json lists no fixture ${name}: the checkout has no such import fixture`).toBe(true);
  const fixture = found as JsonObject;
  expect(fixture['lanes'], `${name} runs in the import lane alone`).toEqual(['import']);
  return fixture;
}
export const nameOf = (fixture: JsonObject): string => String(fixture['name']);
export function gltfPath(fixture: JsonObject): string {
  const path = String(fixture['gltf'] ?? '');
  expect(path, `${nameOf(fixture)} names its glTF`).not.toBe('');
  return isAbsolute(path) ? path : join(REPO, path);
}
export const sidecarPath = (gltf: string): string => join(dirname(gltf), `${basename(gltf, extname(gltf))}.import.json`);
export function twinOf(fixture: JsonObject, name: string): JsonObject {
  const found = arr(fixture['twins'], `${nameOf(fixture)}'s twins`).find((t) => isObject(t) && t['name'] === name);
  return obj(found, `${nameOf(fixture)}'s twin ${name}`);
}
export const comparisonsListed = (fixture: JsonObject): string[] => arr(fixture['comparisons'], `${nameOf(fixture)}'s comparisons`).map(String);

export function setAt(doc: JsonObject, pointer: string, value: JsonValue): void {
  const keys = pointer.replace(/^\//, '').split('/').map((k) => k.replace(/~1/g, '/').replace(/~0/g, '~'));
  let at: JsonValue = doc;
  for (const key of keys.slice(0, -1)) {
    const holder = at as Record<string, JsonValue>;
    holder[key] ??= {};
    at = holder[key]!;
  }
  (at as Record<string, JsonValue>)[keys.at(-1)!] = value;
}
export function variantOf(doc: JsonObject, twin: JsonObject): JsonObject {
  const copy = structuredClone(doc);
  for (const [pointer, value] of Object.entries(obj(twin['set'], `the twin ${String(twin['name'])}'s set`))) setAt(copy, pointer, value);
  return copy;
}

export function installImporter(path: string, plan: Plan): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `#!${process.execPath}\n${readFileSync(STUB, 'utf8')}`);
  chmodSync(path, 0o755);
  setPlan(path, plan);
}
export function setPlan(importer: string, plan: Plan): void {
  writeFileSync(`${importer}.plan.json`, JSON.stringify(plan));
}
export function requestsSent(importer: string): JsonObject[] {
  const log = `${importer}.log`;
  return existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean).map((line) => obj(JSON.parse(line) as JsonValue, 'a logged request')) : [];
}
export const importsIn = (requests: JsonObject[]): JsonObject[] => requests.filter((r) => r['op'] === 'import');

let built = false;
export function ensureDeepShow(): void {
  if (built) return;
  const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', DEEP_LEASE_WAIT: process.env['DEEP_LEASE_WAIT'] ?? '120' };
  const r = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', 'build', '--locked', '-p', 'deep-show'], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) blocked(`cargo build --locked -p deep-show under scripts/lease exited ${String(r.status)}: ${(r.stderr ?? '').slice(-2000)}`);
  built = true;
}

export function world(plan: Plan | null): World {
  shippedLane();
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-141-import-')));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const w: World = { dir, suite: join(dir, 'suite.json'), store: join(dir, 'store'), home: join(dir, 'home'), importer: join(dir, 'bin', 'importer') };
  mkdirSync(w.home);
  if (plan) installImporter(w.importer, plan);
  ensureDeepShow();
  return w;
}
export function writeSuite(w: World, fixtures: JsonObject[]): void {
  const lane = { ...shippedLane(), importer: w.importer };
  writeFileSync(w.suite, JSON.stringify({ lanes: { import: lane }, fixtures, waivers: [], expected_failures: [] }, null, 2));
}
export function worldWith(fixtures: JsonObject[], plan: Plan): World {
  const w = world(plan);
  writeSuite(w, fixtures);
  return w;
}
export function copiedFixture(w: World, name: string, sidecar: JsonObject): JsonObject {
  const fixture = shippedFixture(name);
  const from = gltfPath(fixture);
  mkdirSync(join(w.dir, 'io'), { recursive: true });
  const to = join(w.dir, 'io', basename(from));
  copyFileSync(from, to);
  writeFileSync(sidecarPath(to), JSON.stringify(sidecar));
  return { ...fixture, gltf: to };
}

export const newCommit = (): string => randomBytes(20).toString('hex');
const ran = (r: SpawnSyncReturns<string>): string => `exit ${String(r.status)}${r.error ? ` (${r.error.message})` : ''}\nstdout: ${(r.stdout ?? '').slice(-2500)}\nstderr: ${(r.stderr ?? '').slice(-2500)}`;
function lastLine(r: SpawnSyncReturns<string>, what: string): JsonObject {
  let parsed: JsonValue | undefined;
  try {
    parsed = JSON.parse((r.stdout ?? '').trim().split('\n').at(-1) ?? '') as JsonValue;
  } catch {
    parsed = undefined;
  }
  expect(isObject(parsed), `${what} prints one JSON object as its last line; ${ran(r)}`).toBe(true);
  return parsed as JsonObject;
}
export interface Where { shipped?: boolean; home?: string; commit?: string }
function suiteScript(w: World, args: string[], where: Where): SpawnSyncReturns<string> {
  const suite = where.shipped ? [] : ['--suite', w.suite];
  return spawnSync(process.execPath, [SUITE_SCRIPT, ...args, ...suite, '--store', w.store, '--commit', where.commit ?? newCommit()], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, env: { ...process.env, HOME: where.home ?? w.home },
  });
}
export function runImport(w: World, where: Where = {}): JsonObject {
  const record = lastLine(suiteScript(w, ['run', 'import'], where), 'parity-suite.mjs run import');
  expect(record['lane'], `the record is the import lane's: ${show(record, 600)}`).toBe('import');
  arr(record['rows'], "the import lane's rows");
  return record;
}
export function promote(w: World, fixture: string, where: Where = {}): JsonObject {
  return lastLine(suiteScript(w, ['promote', fixture], where), `parity-suite.mjs promote ${fixture}`);
}

export function askLane(w: World, fixture: JsonObject, twins: (JsonObject | null)[]): JsonObject[] {
  const runner = arr(shippedLane()['runner'], 'lanes.import.runner').map(String);
  const context = { suite: w.suite, store: w.store, commit: newCommit(), planted: null, base: null };
  const input = twins.map((twin) => `${JSON.stringify({ lane: 'import', fixture: nameOf(fixture), twin, ...context })}\n`).join('');
  const r = spawnSync(runner[0]!, runner.slice(1), { cwd: REPO, input, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, env: { ...process.env, HOME: w.home } });
  const lines = (r.stdout ?? '').split('\n').filter((line) => line.trim());
  expect(lines.length, `${runner.join(' ')} answers each of the ${twins.length} requests with one line; ${ran(r)}`).toBe(twins.length);
  return lines.map((line) => obj(JSON.parse(line) as JsonValue, `${runner.join(' ')}'s reply`));
}

export const oracleOf = (row: JsonObject): JsonObject => obj(row['oracle'], `${String(row['fixture'])}'s oracle (${said(row)})`);
export function named(list: JsonValue | undefined, name: string, what: string): JsonObject {
  const found = arr(list, what).find((entry) => isObject(entry) && entry['name'] === name);
  return obj(found, `${name} in ${what} (${show(list, 1500)})`);
}
export const oracleComparison = (row: JsonObject, name: string): JsonObject => named(oracleOf(row)['comparisons'], name, `${String(row['fixture'])}'s oracle.comparisons`);
export const clipsOf = (row: JsonObject): JsonObject[] => arr(oracleOf(row)['clips'], `${String(row['fixture'])}'s oracle.clips`).map((c) => obj(c, 'a clip'));
export const clipOf = (row: JsonObject, name: string): JsonObject => named(oracleOf(row)['clips'], name, `${String(row['fixture'])}'s oracle.clips`);

export function parentsOf(doc: JsonObject): Map<number, number | null> {
  const nodes = arr(doc['nodes'], 'the glTF nodes').map((n) => obj(n, 'a glTF node'));
  const parents = new Map<number, number | null>(nodes.map((_, i) => [i, null]));
  nodes.forEach((node, i) => (Array.isArray(node['children']) ? node['children'] : []).forEach((child) => parents.set(Number(child), i)));
  return parents;
}
export const jointsOf = (doc: JsonObject): number[] => [...new Set(arr(doc['skins'], 'the glTF skins').flatMap((s) => arr(obj(s, 'a skin')['joints'], 'a skin\'s joints').map(Number)))];

export function sizeOf(path: string): number {
  if (!existsSync(path)) return 0;
  const stat = statSync(path);
  if (!stat.isDirectory()) return stat.size;
  return readdirSync(path).reduce((sum, entry) => sum + sizeOf(join(path, entry)), 0);
}
