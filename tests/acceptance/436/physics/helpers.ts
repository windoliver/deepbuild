import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { accessSync, chmodSync, constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, onTestFinished } from 'vitest';
import { arr, blocked, isObject, obj, rowOf, show, type JsonObject, type JsonValue } from '../../458/suite/helpers.ts';

export { arr, isObject, obj, rowOf, show, type JsonObject, type JsonValue };

for (const key of Object.keys(process.env)) if (key.startsWith('GIT_')) delete process.env[key];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = realpathSync(join(HERE, '..', '..', '..', '..'));
export const TIMEOUT = 3_600_000;
export const AC = {
  1: 'AC1 #436.342bfa53',
  2: 'AC2 #436.b5a2929b',
  3: 'AC3 #436.668760e1',
  13: 'AC13 #436.87096b9a',
} as const;
export const OMI_FIXTURE = 'parity/io/gltf-omi-physics.scene';
export const PROFILE = 'godot';
export const ENGINE_PROFILES = 'profile.engine@1';
export const NAMED_OPTIONS = ['name_suffixes', 'node_type_suffixes', 'bake_fps'];
export const NEAR = 1e-5;
const INSTALLED_IMPORTER = join(homedir(), '.deepbuild', 'import-oracle', 'importer');
const SUITE_SCRIPT = join(REPO, 'scripts', 'parity-suite.mjs');
const SHIPPED = join(REPO, 'scripts', 'parity-suite.json');
const SHIPPED_SIDECAR = join(REPO, 'parity', 'io', 'import-settings.import.json');
const STUB = join(HERE, 'fixtures', 'stub-importer.cjs');
const FAITHFUL_STUB = join(REPO, 'tests', 'acceptance', '141', 'fixtures', 'stub-importer.cjs');
const TARGET = process.env['CARGO_TARGET_DIR'] ? (isAbsolute(process.env['CARGO_TARGET_DIR']) ? process.env['CARGO_TARGET_DIR'] : join(REPO, process.env['CARGO_TARGET_DIR'])) : join(REPO, 'target');

export const num = (v: JsonValue | undefined, what: string): number => {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a number, got ${show(v, 200)}`).toBe(true);
  return v as number;
};
export const readJson = (path: string): JsonObject => obj(JSON.parse(readFileSync(path, 'utf8')) as JsonValue, path);
export const verdictOf = (v: JsonObject): string => String(v['verdict'] ?? '');
export const reasonOf = (v: JsonObject): string => String(v['reason'] ?? '');
export const said = (v: JsonObject): string => show({ verdict: v['verdict'] ?? null, reason: v['reason'] ?? null, comparisons: v['comparisons'] ?? null }, 2500);
export function named(list: JsonValue | undefined, name: string, what: string): JsonObject {
  return obj(arr(list, what).find((e) => isObject(e) && e['name'] === name), `${name} in ${what} (${show(list, 1500)})`);
}

let built = false;
export function deepShow(): string {
  const bin = join(TARGET, 'debug', 'deep-show');
  if (built) return bin;
  const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', DEEP_LEASE_WAIT: process.env['DEEP_LEASE_WAIT'] ?? '120' };
  const r = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', 'build', '--locked', '-p', 'deep-show'], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) blocked(`cargo build --locked -p deep-show under scripts/lease exited ${String(r.status)}: ${(r.stderr ?? '').slice(-2000)}`);
  built = true;
  return bin;
}

export function putEvidence(store: string, bytes: Buffer): string {
  const sha = createHash('sha256').update(bytes).digest('hex');
  mkdirSync(join(store, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(store, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}

export function folder(prefix: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `deep-436-${prefix}-`)));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const DOC_ID = '01JB0436P00000000000000001';
const YOU = { pid: 3002, start: 3_000 };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }];

export function showRun(evidence: string, calls: JsonObject[]): JsonObject[] {
  const scenario = {
    evidence, sessions: {}, processes: PROCESSES, panels: { main: { rect: [0, 0, 1920, 1080] } }, docs: { [DOC_ID]: { panel: 'main' } },
    calls,
  };
  const r = spawnSync(deepShow(), ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024 });
  expect(r.status, `deep-show run exits 0; stderr: ${(r.stderr ?? '').slice(-2000)}`).toBe(0);
  const answer = obj(JSON.parse((r.stdout ?? '').split('\n')[0] ?? '') as JsonValue, 'deep-show run\'s answer');
  expect(answer['ok'], `deep-show run takes the scenario: ${show(answer, 2000)}`).toBe(true);
  return arr(answer['replies'], 'the replies').map((v, i) => obj(v, `reply ${i}`));
}

export function engineProfiles(evidence: string): JsonObject[] {
  const rows: JsonObject[] = [];
  let cursor: string | undefined;
  do {
    const [reply] = showRun(evidence, [{ call: 'deep_kinds', op: 'list', registry: ENGINE_PROFILES, ...(cursor ? { cursor } : {}) }]);
    const registry = arr(reply!['registries'], 'deep_kinds list registries').filter(isObject).find((r) => r['name'] === ENGINE_PROFILES);
    expect(registry, `deep_kinds lists the registry ${ENGINE_PROFILES}: ${show(reply!['registries'], 600)}`).toBeDefined();
    rows.push(...arr(registry!['entries'], `${ENGINE_PROFILES}'s entries`).map((e) => obj(e, 'an engine profile')));
    cursor = typeof reply!['next'] === 'string' ? reply!['next'] : undefined;
  } while (cursor);
  return rows;
}

export function exportThrough(dir: string, doc: JsonObject, gltf: JsonObject): JsonObject {
  const evidence = join(dir, 'evidence');
  mkdirSync(evidence, { recursive: true });
  const file = join(dir, `${PROFILE}.glb`);
  const call = { call: 'export', doc: DOC_ID, out: join(dir, 'plain.glb'), video: { codec: 'gltf' }, range: { still: { t: 0 } }, gltf: { ...gltf, outputs: { [PROFILE]: { profile: PROFILE, file } } } };
  const [presented, reply] = showRun(evidence, [{ call: 'deep show', peer: YOU, doc: DOC_ID, document: doc, include: ['issues'] }, call]);
  expect(presented!['outcome'], `the document is presented: ${show(presented, 1500)}`).toBe('presented');
  expect(reply!['outcome'], `the export through the ${PROFILE} profile is written: ${show(reply, 2500)}`).toBe('exported');
  const receipt = obj(reply!['receipt'], 'the receipt');
  obj(obj(receipt['outputs'], 'receipt.outputs')[PROFILE], `receipt.outputs.${PROFILE}`);
  expect(existsSync(file), `the export wrote the ${PROFILE} output at its file`).toBe(true);
  return receipt;
}

export function shippedSuite(): JsonObject {
  return readJson(SHIPPED);
}
export function shippedLane(): JsonObject {
  return obj(obj(shippedSuite()['lanes'], 'the shipped lanes')['import'], 'the shipped lanes.import');
}
export function shippedImportFixtures(): JsonObject[] {
  return arr(shippedSuite()['fixtures'], 'the shipped fixtures').filter((f): f is JsonObject => isObject(f) && Array.isArray(f['lanes']) && f['lanes'].includes('import'));
}
export function shippedFixture(name: string): JsonObject {
  const found = shippedImportFixtures().find((f) => f['name'] === name);
  expect(isObject(found), `scripts/parity-suite.json lists ${name} in the import lane; its import fixtures are ${JSON.stringify(shippedImportFixtures().map((f) => f['name']))}`).toBe(true);
  return found as JsonObject;
}
export const fromRepo = (path: string): string => (isAbsolute(path) ? path : join(REPO, path));

export interface Plan { other?: string[]; drops?: string[] }
export interface LaneWorld { dir: string; suite: string; store: string; home: string; importer: string }

function executable(path: string): boolean {
  try { accessSync(path, constants.X_OK); return true; } catch { return false; }
}
export function laneWorld(plan: Plan | 'installed'): LaneWorld {
  shippedLane();
  const dir = folder('lane');
  const installed = plan === 'installed';
  const w: LaneWorld = { dir, suite: join(dir, 'suite.json'), store: join(dir, 'store'), home: installed ? homedir() : join(dir, 'home'), importer: installed ? INSTALLED_IMPORTER : join(dir, 'bin', 'importer') };
  if (installed) {
    if (!executable(INSTALLED_IMPORTER)) blocked(`the free headless importer isn't installed at ~/.deepbuild/import-oracle/importer, so its import can't run here`);
  } else {
    mkdirSync(w.home, { recursive: true });
    mkdirSync(dirname(w.importer), { recursive: true });
    writeFileSync(w.importer, `#!${process.execPath}\n${readFileSync(STUB, 'utf8')}`);
    chmodSync(w.importer, 0o755);
    writeFileSync(`${w.importer}.plan.json`, JSON.stringify({ name: 'stub importer', version: '1.0', runner: '1.0', faithful: FAITHFUL_STUB, ...plan }));
  }
  deepShow();
  return w;
}
export function writeSuite(w: LaneWorld, fixtures: JsonObject[]): void {
  writeFileSync(w.suite, JSON.stringify({ lanes: { import: { ...shippedLane(), importer: w.importer } }, fixtures, waivers: [], expected_failures: [] }, null, 2));
}
export const sentRequests = (w: LaneWorld): JsonObject[] =>
  existsSync(`${w.importer}.log`) ? readFileSync(`${w.importer}.log`, 'utf8').split('\n').filter(Boolean).map((l) => obj(JSON.parse(l) as JsonValue, 'a logged request')) : [];

const ran = (r: SpawnSyncReturns<string>): string => `exit ${String(r.status)}\nstdout: ${(r.stdout ?? '').slice(-2500)}\nstderr: ${(r.stderr ?? '').slice(-2500)}`;
export function runLane(w: LaneWorld): JsonObject {
  const r = spawnSync(process.execPath, [SUITE_SCRIPT, 'run', 'import', '--suite', w.suite, '--store', w.store, '--commit', randomBytes(20).toString('hex')], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, env: { ...process.env, HOME: w.home },
  });
  let record: JsonValue | undefined;
  try { record = JSON.parse((r.stdout ?? '').trim().split('\n').at(-1) ?? '') as JsonValue; } catch { record = undefined; }
  expect(isObject(record), `parity-suite.mjs run import prints its record; ${ran(r)}`).toBe(true);
  return record as JsonObject;
}
export function askLane(w: LaneWorld, fixture: JsonObject, twins: (JsonObject | null)[]): JsonObject[] {
  const runner = arr(shippedLane()['runner'], 'lanes.import.runner').map(String);
  const context = { suite: w.suite, store: w.store, commit: randomBytes(20).toString('hex'), planted: null, base: null };
  const input = twins.map((twin) => `${JSON.stringify({ lane: 'import', fixture: fixture['name'], twin, ...context })}\n`).join('');
  const r = spawnSync(runner[0]!, runner.slice(1), { cwd: REPO, input, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, env: { ...process.env, HOME: w.home } });
  const lines = (r.stdout ?? '').split('\n').filter((l) => l.trim());
  expect(lines.length, `the import lane answers each request with one line; ${ran(r)}`).toBe(twins.length);
  return lines.map((l) => obj(JSON.parse(l) as JsonValue, 'a lane reply'));
}

export function documentFixture(w: LaneWorld, name: string, doc: JsonObject, entry: JsonObject): JsonObject {
  const io = join(w.dir, 'io');
  mkdirSync(io, { recursive: true });
  const document = join(io, `${name}.json`);
  writeFileSync(document, JSON.stringify(doc));
  copyFileSync(SHIPPED_SIDECAR, join(io, `${name}.import.json`));
  return { name: `io/${name}.scene`, lanes: ['import'], backends: [], owner: 'you', document, ...entry };
}

export const oracleOf = (row: JsonObject): JsonObject => obj(row['oracle'], `the oracle of ${String(row['fixture'] ?? 'the reply')} (${said(row)})`);
export const comparisonIn = (reply: JsonObject, name: string): JsonObject => named(reply['comparisons'], name, 'the reply\'s comparisons');
export function importedOf(row: JsonObject): JsonObject {
  const path = oracleOf(row)['evidence'];
  expect(typeof path === 'string' && existsSync(path), `the lane kept the importer's reply as evidence: ${show(path, 300)}`).toBe(true);
  return readJson(path as string);
}

export interface Shape { kind: string; size?: number[]; radius?: number; height?: number }
export function inImporterTerms(shape: JsonObject): Shape {
  const kind = String(shape['kind']);
  const half = (k: string): number => num(shape[k], `the ${kind}'s ${k}`);
  if (kind === 'box') return { kind, size: arr(shape['half'], 'a box\'s half').map((v) => 2 * num(v, 'a half extent')) };
  if (kind === 'sphere') return { kind, radius: half('radius') };
  if (kind === 'capsule') return { kind, radius: half('radius'), height: 2 * (half('half_height') + half('radius')) };
  if (kind === 'cylinder') return { kind, radius: half('radius'), height: 2 * half('half_height') };
  return { kind };
}
export function worldOf(doc: JsonObject): { bodies: string[]; shapes: Shape[] } {
  const worlds = Object.values(obj(doc['worlds'], 'the document\'s worlds')).filter(isObject).filter((w) => w['kind'] === 'physics.world@1');
  expect(worlds.length, 'the document holds a physics world').toBeGreaterThan(0);
  const bodies: string[] = [];
  const shapes: Shape[] = [];
  for (const world of worlds) {
    const library = obj(world['shapes'], 'the world\'s shapes');
    for (const body of Object.values(obj(world['bodies'], 'the world\'s bodies')).filter(isObject)) {
      bodies.push(String(body['kind']));
      for (const use of arr(body['shapes'], 'a body\'s shapes').filter(isObject)) shapes.push(inImporterTerms(obj(library[String(use['shape'])], `the shape ${String(use['shape'])}`)));
    }
  }
  return { bodies, shapes };
}
export function importedShapes(imported: JsonObject): Shape[] {
  return arr(imported['shapes'], 'the import\'s shapes').filter(isObject).map((s) => ({
    kind: String(s['kind']),
    ...(Array.isArray(s['size']) ? { size: s['size'].map(Number) } : {}),
    ...(typeof s['radius'] === 'number' ? { radius: s['radius'] } : {}),
    ...(typeof s['height'] === 'number' ? { height: s['height'] } : {}),
  }));
}
export const importedBodies = (imported: JsonObject): string[] => arr(imported['bodies'], 'the import\'s bodies').filter(isObject).map((b) => String(b['type']));
export function sameShape(a: Shape, b: Shape): boolean {
  if (a.kind !== b.kind) return false;
  const close = (x: number | undefined, y: number | undefined): boolean => (x === undefined ? true : y !== undefined && Math.abs(x - y) <= NEAR);
  const sized = a.size === undefined || (b.size !== undefined && a.size.length === b.size.length && a.size.every((v, i) => close(v, b.size![i])));
  return sized && close(a.radius, b.radius) && close(a.height, b.height);
}
export function unmatched(want: Shape[], got: Shape[]): Shape[] {
  const left = [...got];
  return want.filter((s) => {
    const at = left.findIndex((g) => sameShape(s, g));
    if (at < 0) return true;
    left.splice(at, 1);
    return false;
  });
}

const item = (id: string, order: number, rest: JsonObject): JsonObject => ({ id, name: id, order: `a${String(order).padStart(4, '0')}`, ...rest });
export const WORLD = 'phys';
export const BODIES: Record<string, { kind: string; shape: JsonObject; pos: number[]; mesh: JsonObject }> = {
  crate: { kind: 'dynamic', shape: { kind: 'box', half: [0.5, 0.25, 1] }, pos: [0, 0.25, 0], mesh: { kind: 'mark.box@1', params: { size: [1, 0.5, 2] } } },
  pillar: { kind: 'static', shape: { kind: 'capsule', half_height: 0.6, radius: 0.3 }, pos: [2, 0.9, 0], mesh: { kind: 'mark.cylinder@1', params: { size: [0.6, 1.8, 0.6] } } },
  drum: { kind: 'static', shape: { kind: 'cylinder', half_height: 0.6, radius: 0.3 }, pos: [-2, 0.6, 0], mesh: { kind: 'mark.cylinder@1', params: { size: [0.6, 1.2, 0.6] } } },
};
export function physicsDoc(id: string, more: Record<string, JsonObject> = {}, extra: JsonObject = {}): JsonObject {
  const items: JsonObject = {
    cam: item('cam', 0, { kind: 'camera@1', params: { projection: 'perspective', position: [6, 4, 8], target: [0, 1, 0], fov: 45 } }),
    wood: item('wood', 1, { kind: 'material@1', params: { base_color: [0.6, 0.4, 0.2, 1], roughness: 0.7 } }),
  };
  let k = 2;
  for (const [id, b] of Object.entries(BODIES)) items[id] = item(id, k++, { ...b.mesh, at: { pos: b.pos }, material: 'wood' });
  for (const [id, rest] of Object.entries(more)) items[id] = item(id, k++, rest);
  return {
    id, format: 1, profile: 'scene', title: id, description: `${id}: a #436 acceptance fixture.`, size: [960, 540], camera: 'cam', safe: 24,
    requires: { modules: { scene3d: '^1' } }, ...extra, items,
    worlds: {
      [WORLD]: {
        kind: 'physics.world@1', dimensions: 3, step_rate: 60, gravity: [0, -9.81, 0],
        capacity: { bodies: 8, shapes: 8, joints: 0, contacts: 32, particles: 0 }, backend: { name: 'rapier3d', version: '=0.36.1' },
        shapes: Object.fromEntries(Object.entries(BODIES).map(([id, b]) => [id, b.shape])),
        bodies: Object.fromEntries(Object.entries(BODIES).map(([id, b]) => [id, { kind: b.kind, shapes: [{ shape: id }], pose: { pos: b.pos }, ...(b.kind === 'dynamic' ? { mass: 2 } : {}) }])),
      },
    },
  };
}
export const COLLISION: JsonObject = { collision: { from: WORLD } };
