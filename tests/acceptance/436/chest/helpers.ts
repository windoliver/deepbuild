import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { CHEST_TRIANGLES, chestDocument } from '../../1914/fixtures.ts';
import { REPO, brief, isObject, run, sha256, type JsonObject, type JsonValue } from '../../1938/helpers.ts';
import { arr, obj, type Gltf } from '../../434/export/helpers.ts';

for (const key of Object.keys(process.env)) if (/^GIT_/.test(key)) delete process.env[key];

export const AC = {
  4: 'AC4 #436.304bfece',
  5: 'AC5 #436.f6b46e1f',
  6: 'AC6 #436.83ac3ec4',
  7: 'AC7 #436.ca9d9474',
  10: 'AC10 #436.b4fb0565',
} as const;
export const CRITERION = { 4: '#436.304bfece', 6: '#436.83ac3ec4' } as const;
export const TIMEOUT = 3_600_000;
export const REGISTRY = 'profile.engine@1';
export const IMPORTER_PROFILES = ['gltf', 'godot', 'blender', 'unity', 'unreal'] as const;
export const FREE_IMPORTS = ['godot', 'blender'] as const;
export const SIGNED_IN = ['unity', 'unreal'] as const;
export const VALIDATOR_TOOL = 'gltf-validator@2.0.0-dev.3.10';
export const VALIDATOR_VERSION = '2.0.0-dev.3.10';
export const ENCODED = ['EXT_meshopt_compression', 'KHR_meshopt_compression', 'KHR_draco_mesh_compression', 'KHR_texture_basisu'];
export const ERROR_LINE = /Error|ERROR|Traceback/;

const HERE = dirname(fileURLToPath(import.meta.url));
export const DOC = '01JB0436C00000000000000001';
const ALPHA = 'sess-alpha';
const YOU = { pid: 3002, start: 3_000 };
const SESSIONS: JsonObject = { [ALPHA]: { thread: 'thread-alpha', name: 'Claude Code: the chest', process: { pid: 4100, start: 1_000 } } };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 },
  { pid: 3002, ppid: 3001, start: 3_000 }, { pid: 4100, ppid: 3001, start: 1_000 },
];

export const homeless = (path: string): string => path.split(homedir()).join('~');
export const str = (v: JsonValue | undefined): string => (typeof v === 'string' ? v : '');

export function showRun(bin: string, evidence: string, document: JsonObject | null, calls: JsonObject[], extra: JsonObject = {}): JsonObject[] {
  const scenario: JsonObject = {
    evidence, sessions: SESSIONS, processes: PROCESSES, panels: { main: { rect: [0, 0, 1920, 1080] } },
    docs: document ? { [DOC]: { panel: 'main' } } : {}, ...extra,
    calls: [...(document ? [{ call: 'deep show', peer: YOU, doc: DOC, document, include: ['issues'] }] : []), ...calls],
  };
  const replies = run(bin, scenario);
  if (!document) return replies;
  expect(replies[0]!['outcome'], `${String(document['id'])} is presented: ${brief(replies[0], 2500)}`).toBe('presented');
  return replies.slice(1);
}

export function profileRows(bin: string, evidence: string): Map<string, JsonObject> {
  const rows = new Map<string, JsonObject>();
  let cursor: string | undefined;
  for (let page = 0; page < 50; page++) {
    const [reply] = showRun(bin, evidence, null, [{ call: 'deep_kinds', op: 'list', registry: REGISTRY, ...(cursor ? { cursor } : {}) }]);
    expect(reply!['error'], `deep_kinds lists ${REGISTRY}, not refuses: ${brief(reply, 2000)}`).toBeUndefined();
    const registries = arr(reply!['registries'], 'deep_kinds list: registries').filter(isObject);
    const found = registries.find((r) => r['name'] === REGISTRY);
    expect(found, `deep_kinds lists the registry ${REGISTRY}; it lists ${registries.map((r) => String(r['name'])).join(', ') || 'none'}`).toBeDefined();
    for (const e of arr(found!['entries'] ?? [], `${REGISTRY}: entries`).filter(isObject)) rows.set(String(e['name']), e);
    cursor = typeof reply!['next'] === 'string' && reply!['next'] !== '' ? reply!['next'] : undefined;
    if (!cursor) break;
  }
  return rows;
}
export function profileOf(rows: Map<string, JsonObject>, name: string): JsonObject {
  expect(rows.has(name), `${REGISTRY} holds the profile ${name}; it holds ${[...rows.keys()].join(', ') || 'none'}`).toBe(true);
  return rows.get(name)!;
}
export const fieldOf = (row: JsonObject, key: string): JsonObject => (isObject(row[key]) ? row[key] : {});
export const extensionOf = (row: JsonObject): string => (row['format'] === 'gltf' ? 'gltf' : 'glb');

export const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by the #436 acceptance suite' };
const CAMERA: JsonObject = { kind: 'camera@1', params: { projection: 'perspective', position: [3, 2, 4], target: [0.5, 0.4, 0.25], fov: 45 } };

function withIds(items: Record<string, JsonObject>): JsonObject {
  const out: JsonObject = {};
  let k = 0;
  for (const [key, item] of Object.entries(items)) out[key] = { id: key, name: key, order: `b${String(k++).padStart(4, '0')}`, ...item };
  return out;
}
export function sceneOf(id: string, items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #436 acceptance fixture.`, size: [960, 540], camera: 'cam',
    requires: { modules: { scene3d: '^1' } }, ...extra, items: withIds({ cam: CAMERA, ...items }),
  };
}

export const CHEST_WORLD: JsonObject = {
  kind: 'physics.world@1', dimensions: 3, step_rate: 60, substeps: 1, gravity: [0, -9.81, 0], seed: 436, mode: 'dynamic',
  capacity: { bodies: 2, shapes: 2, joints: 0, contacts: 8, particles: 0 }, backend: { name: 'rapier3d', version: '=0.36.1' },
  shapes: { hull: { kind: 'box', half: [0.55, 0.375, 0.3] } },
  bodies: { chest: { kind: 'static', shapes: [{ shape: 'hull' }], pose: { pos: [0.5, 0.375, 0.25] } } },
};
export function chestScene(sha: string): JsonObject {
  const items: Record<string, JsonObject> = { ...(chestDocument()['items'] as Record<string, JsonObject>) };
  items['chest'] = { kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, material: 'wood', at: { pos: [0, 0, 0] } };
  return sceneOf('chest-436', items, { assets: { chest: { sha256: sha, kind: 'mesh', license: LICENSE } }, worlds: { props: CHEST_WORLD } });
}
const LOD1_TRIANGLES = 800;
const LOD2_TRIANGLES = 300;
export const LOD_TRIANGLES = [CHEST_TRIANGLES, LOD1_TRIANGLES, LOD2_TRIANGLES];
export const CHEST_JOBS: JsonObject = {
  unwrap: { kind: 'unwrap', tool: 'xatlas@1.1.0', params: { uv: 'uv1', texel_density: 256, resolution: 1024, padding: 32 }, inputs: { mesh: 'chest' } },
  bake: { kind: 'bake', tool: 'deep-bake@1.0.0', params: { from: 'document', mode: 'atlas', maps: ['base_color', 'normal', 'metallic', 'roughness', 'emission'], size: 1024, uv: 'uv1', padding: 16 }, inputs: { document: 'document', mesh: 'unwrap.mesh' } },
  pack: { kind: 'pack', tool: 'deep-pack@1.0.0', params: { orm: { r: 1, g: 'roughness', b: 'metallic' } }, inputs: { roughness: 'bake.roughness', metallic: 'bake.metallic' } },
  encode: { kind: 'texture.encode', tool: 'ktx@4.4.2', params: {}, inputs: { base_color: 'bake.base_color', emission: 'bake.emission', normal: 'bake.normal', orm: 'pack.orm' } },
  tangents: { kind: 'tangents', tool: 'mikktspace@1.0.1', params: { uv: 'uv1' }, inputs: { mesh: 'unwrap.mesh' } },
  lods: { kind: 'simplify', tool: 'meshoptimizer@1.3.1', params: { levels: [{ ratio: 1, max_triangles: LOD1_TRIANGLES }, { ratio: 1, max_triangles: LOD2_TRIANGLES }] }, inputs: { mesh: 'tangents.mesh' } },
};
export function chestGltf(outputs: JsonObject): JsonObject {
  return {
    keep: { ids: 'extras' },
    lods: { from: 'jobs', levels: LOD_TRIANGLES.map((triangles) => ({ triangles })) },
    collision: { from: 'props', body: 'chest' },
    textures: { size: 1024, maps: ['base_color', 'normal', 'metallic', 'roughness', 'emission'], uv: 'uv1' },
    jobs: CHEST_JOBS,
    outputs,
  };
}
export function profileOutputs(dir: string, stem: string, names: readonly string[], rows: Map<string, JsonObject>): { outputs: JsonObject; paths: Record<string, string> } {
  const paths: Record<string, string> = {};
  for (const n of names) paths[n] = join(dir, `${stem}-${n}.${extensionOf(rows.get(n) ?? {})}`);
  return { outputs: Object.fromEntries(names.map((n) => [n, { profile: n, file: paths[n]! }])), paths };
}

export function exportCall(out: string, gltf: JsonObject): JsonObject {
  return { call: 'export', doc: DOC, out, video: { codec: 'gltf' }, range: { still: { t: 0 } }, gltf };
}
export function receiptOf(reply: JsonObject | undefined, what: string): JsonObject {
  expect(reply?.['outcome'], `${what} is exported: ${brief(reply, 3000)}`).toBe('exported');
  return obj(reply!['receipt'], `${what}: receipt`);
}
export const outputRow = (receipt: JsonObject, name: string): JsonObject =>
  obj(obj(receipt['outputs'], 'receipt.outputs')[name], `receipt.outputs.${name}`);
export function writtenOutput(receipt: JsonObject, name: string, path: string): Buffer {
  expect(existsSync(path), `the export wrote ${name}'s file ${basename(path)}`).toBe(true);
  const bytes = readFileSync(path);
  expect(outputRow(receipt, name)['file'], `receipt.outputs.${name}.file is ${basename(path)}'s SHA-256`).toBe(sha256(bytes));
  return bytes;
}

export const used = (g: Gltf): string[] => {
  const json = g.json as unknown as JsonObject;
  return [...new Set([...(Array.isArray(json['extensionsUsed']) ? json['extensionsUsed'] : []), ...(Array.isArray(json['extensionsRequired']) ? json['extensionsRequired'] : [])].map(String))];
};
export function imageBytes(g: Gltf, index: number): Buffer {
  const json = g.json as unknown as JsonObject;
  const image = obj(arr(json['images'], 'images')[index], `image ${index}`);
  const views = arr(json['bufferViews'], 'bufferViews');
  const view = obj(views[Number(image['bufferView'])], `image ${index}'s buffer view`);
  const at = Number(view['byteOffset'] ?? 0);
  return g.bin.subarray(at, at + Number(view['byteLength']));
}
export function ktx2Images(g: Gltf): { index: number; bytes: Buffer }[] {
  const json = g.json as unknown as JsonObject;
  const images = Array.isArray(json['images']) ? json['images'] : [];
  return images.flatMap((image, index) => (isObject(image) && image['mimeType'] === 'image/ktx2' ? [{ index, bytes: imageBytes(g, index) }] : []));
}
export function meshTriangles(g: Gltf, mesh: number): number {
  return (g.json.meshes![mesh]!.primitives).reduce((sum, p) => {
    const count = p.indices === undefined ? g.json.accessors![p.attributes['POSITION']!]!.count : g.json.accessors![p.indices]!.count;
    return sum + ((p.mode ?? 4) === 4 ? Math.floor(count / 3) : 0);
  }, 0);
}

export function gridGlb(name: string, triangles: number): Buffer {
  const n = Math.ceil(Math.sqrt(triangles / 2));
  const positions = new Float32Array((n + 1) * (n + 1) * 3);
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) positions.set([i / n, 0, j / n], (j * (n + 1) + i) * 3);
  const indices = new Uint32Array(n * n * 6);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * (n + 1) + i;
    indices.set([a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2], (j * n + i) * 6);
  }
  const bin = Buffer.concat([Buffer.from(positions.buffer), Buffer.from(indices.buffer)]);
  const json = {
    asset: { version: '2.0', generator: 'deepbuild acceptance 436: a grid over a triangle cap' }, scene: 0, scenes: [{ nodes: [0] }],
    nodes: [{ name, mesh: 0 }], meshes: [{ name, primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: (n + 1) * (n + 1), type: 'VEC3', min: [0, 0, 0], max: [1, 0, 1] },
      { bufferView: 1, componentType: 5125, count: n * n * 6, type: 'SCALAR' },
    ],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: positions.byteLength, target: 34962 }, { buffer: 0, byteOffset: positions.byteLength, byteLength: indices.byteLength, target: 34963 }],
    buffers: [{ byteLength: bin.length }],
  };
  const text = Buffer.from(JSON.stringify(json), 'utf8');
  const jsonChunk = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + jsonChunk.length + 8 + bin.length, 8);
  const chunk = (type: number, body: Buffer): Buffer => { const h = Buffer.alloc(8); h.writeUInt32LE(body.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, body]); };
  return Buffer.concat([header, chunk(0x4e4f534a, jsonChunk), chunk(0x004e4942, bin)]);
}

export function walkerScene(sha: string): JsonObject {
  return sceneOf('walker-436', { hero: { kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, at: { pos: [0, 0, 0] } } }, { assets: { rig: { sha256: sha, kind: 'mesh', license: LICENSE } } });
}
export const walkerGltf = (outputs: JsonObject): JsonObject => ({
  keep: { ids: 'extras' }, skin: { from: 'rig' }, clips: { walk: { from_asset: { asset: 'rig', animation: 'walk' }, loop: true } }, outputs,
});
export const WALK = /^walk([-_ ]?(loop|cycle))?$/i;

export function turnDeg(a: number[], b: number[]): number {
  const columns = (m: number[]): number[][] => [0, 1, 2].map((c) => {
    const v = [m[c * 4]!, m[c * 4 + 1]!, m[c * 4 + 2]!];
    const l = Math.hypot(...v);
    return v.map((x) => x / l);
  });
  const p = columns(a);
  const q = columns(b);
  const trace = p.reduce((s, col, c) => s + col[0]! * q[c]![0]! + col[1]! * q[c]![1]! + col[2]! * q[c]![2]!, 0);
  return (Math.acos(Math.min(1, Math.max(-1, (trace - 1) / 2))) * 180) / Math.PI;
}

interface Manifest { criteria: Record<string, { runners: string[] }>; runners: Record<string, { env: string; default: string; holds: string }> }
export function readManifest(): Manifest {
  return JSON.parse(readFileSync(join(HERE, 'manifest.json'), 'utf8')) as Manifest;
}
export function privateRunnerFolder(): string {
  const r = readManifest().runners['private-runner']!;
  return process.env[r.env] ?? join(homedir(), r.default.replace(/^~\//, ''));
}
export function privateRunnerFor(criterion: string): string {
  const m = readManifest();
  const folder = privateRunnerFolder();
  const held = m.runners['private-runner']!.holds;
  if ((m.criteria[criterion]?.runners ?? []).includes('private-runner') && !existsSync(join(folder, held))) {
    throw Error(`BLOCKED: ${criterion} needs the private runner its acceptance manifest names, and ${homeless(folder)} holds no ${held}. Unblock: install the private runner there, or point ${m.runners['private-runner']!.env} at it; this is not a pass`);
  }
  return folder;
}

const SIDECAR = join(REPO, 'parity', 'io', 'import-settings.import.json');
export function importFixture(name: string, file: string, profile: string, comparisons: string[]): JsonObject {
  copyFileSync(SIDECAR, join(dirname(file), `${basename(file, extname(file))}.import.json`));
  return { name, lanes: ['import'], backends: [], owner: 'you', gltf: file, profile, comparisons };
}
export function runImportLane(dir: string, fixtures: JsonObject[], runner: string): JsonObject {
  const shipped = JSON.parse(readFileSync(join(REPO, 'scripts', 'parity-suite.json'), 'utf8')) as JsonObject;
  const lane = obj(obj(shipped['lanes'], 'the shipped lanes')['import'], 'the shipped import lane');
  mkdirSync(dir, { recursive: true });
  const suite = join(dir, 'suite.json');
  writeFileSync(suite, JSON.stringify({ lanes: { import: lane }, fixtures, waivers: [], expected_failures: [] }, null, 2));
  const r = spawnSync(process.execPath, [join(REPO, 'scripts', 'parity-suite.mjs'), 'run', 'import', '--suite', suite, '--store', join(dir, 'store'), '--commit', randomBytes(20).toString('hex')], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, env: { ...process.env, DEEP_PRIVATE_RUNNER: runner },
  });
  let record: JsonValue | undefined;
  try { record = JSON.parse((r.stdout ?? '').trim().split('\n').at(-1) ?? '') as JsonValue; } catch { record = undefined; }
  expect(isObject(record), `parity-suite.mjs run import prints its record as its last line; exit ${String(r.status)}, stdout ${(r.stdout ?? '').slice(-2000)}, stderr ${(r.stderr ?? '').slice(-2000)}`).toBe(true);
  expect((record as JsonObject)['lane'], `the record is the import lane's: ${brief(record, 800)}`).toBe('import');
  return record as JsonObject;
}
export function laneRow(record: JsonObject, fixture: string): JsonObject {
  const row = arr(record['rows'], 'the import lane\'s rows').find((r) => isObject(r) && r['fixture'] === fixture);
  return obj(row, `the import lane's row for ${fixture} (${brief(record['rows'], 1500)})`);
}
export function importerReading(row: JsonObject): JsonObject {
  const oracle = obj(row['oracle'], `${String(row['fixture'])}'s oracle (${brief(row, 1500)})`);
  const path = str(oracle['evidence']);
  expect(path !== '' && existsSync(path), `${String(row['fixture'])}'s oracle.evidence names the importer's stored reply: ${brief(oracle['evidence'])}`).toBe(true);
  return obj(JSON.parse(readFileSync(path, 'utf8')) as JsonValue, `${String(row['fixture'])}: the importer's reply`);
}
export const asksOf = (record: JsonObject): JsonObject[] => (Array.isArray(record['asks']) ? record['asks'].filter(isObject) : []);

function stopIfRunning(pid: number): boolean {
  try { return process.kill(pid, 'SIGTERM'); } catch { return false; }
}
export interface StubRunner { folder: string; requests: () => JsonObject[]; stop: () => void }
export function stubRunner(folder: string, tools: string[]): StubRunner {
  mkdirSync(folder, { recursive: true });
  copyFileSync(join(HERE, 'fixtures', 'stub-runner.mjs'), join(folder, 'serve.mjs'));
  writeFileSync(join(folder, 'plan.json'), JSON.stringify({ tools }));
  const log = join(folder, 'requests.jsonl');
  const requests = (): JsonObject[] => (existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l) as JsonObject) : []);
  const stop = (): void => {
    for (const r of requests()) if (r['op'] === 'start' && typeof r['pid'] === 'number') stopIfRunning(r['pid']);
  };
  return { folder, requests, stop };
}

export { CHEST_TRIANGLES };
