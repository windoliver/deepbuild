import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { brief, isObject, run, sha256, type JsonObject, type JsonValue } from '../../1938/helpers.ts';
import { ensureDeepShow, shippedLane } from '../../141/helpers.ts';

export { brief, isObject, sha256, type JsonObject, type JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = realpathSync(join(HERE, '..', '..', '..', '..'));
export const TIMEOUT = 3_600_000;
export const AC = {
  4: 'AC4 #436.304bfece',
  5: 'AC5 #436.f6b46e1f',
  6: 'AC6 #436.83ac3ec4',
  7: 'AC7 #436.ca9d9474',
  10: 'AC10 #436.b4fb0565',
} as const;
export const PROFILES = 'profile.engine@1';
export const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by this suite' };
export const VALIDATOR_TOOL = 'gltf-validator@2.0.0-dev.3.10';
export const MANIFEST = join(HERE, 'manifest.json');
export const runnerFolder = (env: NodeJS.ProcessEnv = process.env): string => env['DEEP_PRIVATE_RUNNER'] ?? join(homedir(), '.deepbuild', 'private-runner');
export const homeless = (text: string): string => text.split(homedir()).join('~');

const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-436-chest-')));
  made.push(dir);
  return dir;
}
export function removeTemps(): void {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export function deepShow(): string {
  ensureDeepShow();
  const target = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
  return join(target, 'debug', 'deep-show');
}

const field = (v: JsonValue | undefined, key: string): JsonValue | undefined => (isObject(v) ? v[key] : undefined);
const list = (v: JsonValue | undefined): JsonValue[] => (Array.isArray(v) ? v : []);

export interface Profile { name: string; origin: string; value: JsonObject }
export function shippedProfiles(bin: string): Profile[] {
  const evidence = tempDir();
  const entries: JsonObject[] = [];
  let listed = false;
  let cursor: string | undefined;
  for (let page = 0; page < 64; page++) {
    const [reply] = run(bin, { evidence, calls: [{ call: 'deep_kinds', op: 'list', registry: PROFILES, ...(cursor ? { cursor } : {}) }] });
    const rows = list(reply!['registries']).filter(isObject).filter((r) => r['name'] === PROFILES);
    if (rows.length) listed = true;
    for (const r of rows) entries.push(...list(r['entries']).filter(isObject));
    cursor = typeof reply!['next'] === 'string' ? reply!['next'] : undefined;
    if (!cursor) break;
  }
  expect(listed, `deep_kinds {op: list, registry: ${PROFILES}} lists the shipped engine export profiles`).toBe(true);
  const profiles = entries.map((e) => ({ name: String(e['name']), origin: String(e['origin']), value: isObject(e['value']) ? e['value'] : {} }));
  expect(profiles.length, `${PROFILES} holds plain glTF and one profile per importer: ${profiles.map((p) => p.name).join(', ')}`).toBeGreaterThanOrEqual(2);
  return profiles;
}

export interface Check { tool: string; free: boolean; decision: boolean }
export function checkOf(p: Profile): Check {
  const c = p.value['check'];
  return { tool: String(field(c, 'tool') ?? ''), free: field(c, 'free') === true, decision: field(c, 'decision') === true };
}
export const importsHeadless = (p: Profile): boolean => checkOf(p).tool !== '' && !checkOf(p).tool.startsWith('gltf-validator');
export const freeImport = (p: Profile): boolean => importsHeadless(p) && checkOf(p).free && !checkOf(p).decision;
export const waitsOnYou = (p: Profile): boolean => !checkOf(p).free || checkOf(p).decision;
export const writesGltf = (p: Profile): boolean => p.value['format'] !== 'fbx';
export const refusesOf = (p: Profile): string[] => list(field(p.value['geometry'], 'refuses')).map(String);
export const triangleCapOf = (p: Profile): number | undefined => {
  const cap = field(p.value['geometry'], 'max_triangles');
  return typeof cap === 'number' ? cap : undefined;
};
export const ormOf = (p: Profile): string => String(field(p.value['textures'], 'orm') ?? '');
export const textureFormatOf = (p: Profile): string => String(field(p.value['textures'], 'format') ?? '');
export const sourcesOf = (p: Profile): JsonObject[] => list(p.value['sources']).filter(isObject);
export const datedSource = (s: JsonObject): boolean =>
  typeof s['page'] === 'string' && s['page'].trim() !== '' && typeof s['read'] === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s['read']);
export const fileFor = (dir: string, p: Profile): string => join(dir, `${p.name}.${p.value['format'] === 'gltf' ? 'gltf' : 'glb'}`);
export const outputsFor = (dir: string, profiles: Profile[]): JsonObject =>
  Object.fromEntries(profiles.filter(writesGltf).map((p) => [p.name, { profile: p.name, file: fileFor(dir, p) }]));

export interface Written { json: JsonObject; buffers: Buffer[]; bytes: Buffer; dir: string }
const uriBytes = (dir: string, uri: string): Buffer => (uri.startsWith('data:') ? Buffer.from(uri.slice(uri.indexOf(',') + 1), 'base64') : readFileSync(join(dir, decodeURIComponent(uri))));
export function parseGltf(bytes: Buffer, dir: string, what: string): Written {
  if (bytes.length >= 12 && bytes.readUInt32LE(0) === 0x46546c67) {
    let json: JsonObject | undefined;
    let bin: Buffer = Buffer.alloc(0);
    for (let at = 12; at + 8 <= bytes.length;) {
      const size = bytes.readUInt32LE(at);
      const type = bytes.readUInt32LE(at + 4);
      const body = bytes.subarray(at + 8, at + 8 + size);
      if (type === 0x4e4f534a && !json) json = JSON.parse(body.toString('utf8')) as JsonObject;
      else if (type === 0x004e4942 && !bin.length) bin = body;
      at += 8 + size;
    }
    expect(json, `${what} holds a JSON chunk`).toBeDefined();
    return { json: json!, buffers: [bin], bytes, dir };
  }
  const json = JSON.parse(bytes.toString('utf8')) as JsonObject;
  return { json, buffers: list(json['buffers']).map((b) => uriBytes(dir, String(field(b, 'uri') ?? ''))), bytes, dir };
}
export function readWritten(path: string, what: string): Written {
  expect(existsSync(path), `${what} is written at ${homeless(path)}`).toBe(true);
  return parseGltf(readFileSync(path), dirname(path), what);
}

const WIDTHS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const READERS: Record<number, [number, (b: Buffer, at: number) => number]> = {
  5126: [4, (b, at) => b.readFloatLE(at)],
  5121: [1, (b, at) => b.readUInt8(at)],
  5123: [2, (b, at) => b.readUInt16LE(at)],
  5125: [4, (b, at) => b.readUInt32LE(at)],
};
export function accessorRows(w: Written, index: number): number[][] {
  const a = list(w.json['accessors'])[index];
  const width = WIDTHS[String(field(a, 'type'))] ?? 1;
  const [size, read] = READERS[Number(field(a, 'componentType'))] ?? READERS[5126]!;
  const viewAt = field(a, 'bufferView');
  const count = Number(field(a, 'count') ?? 0);
  if (typeof viewAt !== 'number') return Array.from({ length: count }, () => new Array<number>(width).fill(0));
  const view = list(w.json['bufferViews'])[viewAt];
  const buffer = w.buffers[Number(field(view, 'buffer') ?? 0)] ?? Buffer.alloc(0);
  const stride = Number(field(view, 'byteStride') ?? width * size);
  const start = Number(field(view, 'byteOffset') ?? 0) + Number(field(a, 'byteOffset') ?? 0);
  return Array.from({ length: count }, (_, i) => Array.from({ length: width }, (_, k) => read(buffer, start + i * stride + k * size)));
}
export const nodesOf = (w: Written): JsonObject[] => list(w.json['nodes']).map((n) => (isObject(n) ? n : {}));

export const extensionsOf = (w: Written): string[] => [...new Set([...list(w.json['extensionsUsed']), ...list(w.json['extensionsRequired'])].map(String))];

export interface Picture { index: number; kind: 'png' | 'ktx2' | 'other'; bytes: Buffer }
const KTX2_MAGIC = Buffer.from([0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
export function picturesOf(w: Written): Picture[] {
  return list(w.json['images']).map((image, index) => {
    const view = field(image, 'bufferView');
    let bytes: Buffer;
    if (typeof view === 'number') {
      const v = list(w.json['bufferViews'])[view];
      const start = Number(field(v, 'byteOffset') ?? 0);
      bytes = (w.buffers[Number(field(v, 'buffer') ?? 0)] ?? Buffer.alloc(0)).subarray(start, start + Number(field(v, 'byteLength') ?? 0));
    } else {
      bytes = uriBytes(w.dir, String(field(image, 'uri') ?? ''));
    }
    const kind = bytes.subarray(0, 12).equals(KTX2_MAGIC) ? 'ktx2' : bytes.subarray(0, 8).equals(PNG_MAGIC) ? 'png' : 'other';
    return { index, kind, bytes };
  });
}

export function trianglesByMesh(w: Written): number[] {
  const accessors = list(w.json['accessors']);
  return list(w.json['meshes']).map((m) => list(field(m, 'primitives')).reduce<number>((sum, p) => {
    if ((field(p, 'mode') ?? 4) !== 4) return sum;
    const indices = field(p, 'indices');
    const at = typeof indices === 'number' ? indices : Number(field(field(p, 'attributes'), 'POSITION'));
    return sum + Math.floor(Number(field(accessors[at], 'count') ?? 0) / 3);
  }, 0));
}

export function storedFile(evidence: string, hash: JsonValue | undefined, what: string): Buffer {
  expect(typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash), `${what} is named by a SHA-256, got ${brief(hash)}`).toBe(true);
  const h = hash as string;
  const path = join(evidence, h.slice(0, 2), h.slice(2));
  expect(existsSync(path), `${what} is kept in the evidence store at ${h.slice(0, 2)}/${h.slice(2)}`).toBe(true);
  const bytes = readFileSync(path);
  expect(sha256(bytes), `${what} hashes to its name`).toBe(h);
  return bytes;
}

export function outputReceipt(receipt: JsonObject, name: string): JsonObject {
  const outputs = receipt['outputs'];
  expect(isObject(outputs) && isObject(outputs[name]), `receipt.outputs names the output ${name}: ${brief(outputs, 2000)}`).toBe(true);
  return (outputs as JsonObject)[name] as JsonObject;
}

export interface Manifest { runners: Record<string, { path: string; env: string }>; criteria: Record<string, { runner?: string }> }
export function readManifest(): Manifest {
  const m = JSON.parse(readFileSync(MANIFEST, 'utf8')) as JsonObject;
  const runners = isObject(m['runners']) ? m['runners'] : {};
  const criteria = isObject(m['criteria']) ? m['criteria'] : {};
  return {
    runners: Object.fromEntries(Object.entries(runners).map(([k, v]) => [k, { path: String(field(v, 'path') ?? ''), env: String(field(v, 'env') ?? '') }])),
    criteria: Object.fromEntries(Object.entries(criteria).map(([k, v]) => [k, typeof field(v, 'runner') === 'string' ? { runner: String(field(v, 'runner')) } : {}])),
  };
}
export function runnerNamedOrBlocked(criterion: string): void {
  const m = readManifest();
  const name = m.criteria[criterion]?.runner;
  if (!name) return;
  const r = m.runners[name]!;
  const folder = process.env[r.env] ?? r.path.replace(/^~(?=\/)/, homedir());
  if (!existsSync(join(folder, 'serve.mjs'))) {
    throw Error(`BLOCKED: ${criterion} needs the ${name} runner the acceptance manifest names, and there is none at ${homeless(folder)}. Unblock: install it at ${r.path} or set ${r.env} to its folder; this is not a pass`);
  }
}

export async function runnerTools(folder: string): Promise<string[]> {
  if (!existsSync(join(folder, 'serve.mjs'))) throw Error(`BLOCKED: no private runner at ${homeless(folder)} (serve.mjs is missing); this is not a pass`);
  const child = spawn(process.execPath, [join(folder, 'serve.mjs')], { cwd: folder, stdio: ['ignore', 'pipe', 'ignore'] });
  const exited = once(child, 'exit');
  try {
    const lines = createInterface({ input: child.stdout! });
    const first = await Promise.race([once(lines, 'line').then(([l]) => String(l)), exited.then(() => '')]);
    const url = /^listening (http:\/\/127\.0\.0\.1:\d+)\s*$/.exec(first)?.[1];
    if (!url) throw Error(`BLOCKED: the private runner at ${homeless(folder)} didn't start: it printed ${JSON.stringify(first)}; this is not a pass`);
    const report = (await (await fetch(`${url}/report`)).json()) as JsonObject;
    return list(report['capabilities']).map(String);
  } finally {
    if (child.exitCode === null) {
      child.kill('SIGTERM');
      await exited;
    }
  }
}

export interface Lane { dir: string; suite: string; store: string }
export function laneOf(fixtures: JsonObject[], importer?: string): Lane {
  const dir = tempDir();
  const lane: Lane = { dir, suite: join(dir, 'suite.json'), store: join(dir, 'store') };
  writeFileSync(lane.suite, JSON.stringify({ lanes: { import: { ...shippedLane(), ...(importer ? { importer } : {}) } }, fixtures, waivers: [], expected_failures: [] }, null, 2));
  return lane;
}
export const importFixture = (name: string, gltf: string, profile: string): JsonObject =>
  ({ name, lanes: ['import'], backends: [], owner: 'you', gltf, profile, comparisons: [], twins: [] });
export function askLane(lane: Lane, fixtures: string[], env: NodeJS.ProcessEnv = {}): JsonObject[] {
  const runner = (shippedLane()['runner'] as JsonValue[]).map(String);
  const context = { suite: lane.suite, store: lane.store, commit: randomBytes(20).toString('hex'), planted: null, base: null };
  const input = fixtures.map((fixture) => `${JSON.stringify({ lane: 'import', fixture, twin: null, ...context })}\n`).join('');
  const r = spawnSync(runner[0]!, runner.slice(1), { cwd: REPO, input, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, env: { ...process.env, ...env } });
  const lines = (r.stdout ?? '').split('\n').filter((l) => l.trim());
  expect(lines.length, `${runner.join(' ')} answers each of the ${fixtures.length} fixtures with one line; exit ${String(r.status)}; stderr ${homeless((r.stderr ?? '').slice(-2000))}`).toBe(fixtures.length);
  return lines.map((l) => JSON.parse(l) as JsonObject);
}
export const asksOf = (replies: JsonObject[]): JsonObject[] => replies.flatMap((r) => list(r['asks']).filter(isObject));
export const said = (reply: JsonObject): string => brief({ verdict: reply['verdict'] ?? null, reason: reply['reason'] ?? null, asks: reply['asks'] ?? null }, 1500);
export function importReading(reply: JsonObject, what: string): JsonObject {
  expect(reply['verdict'], `${what}: the import ran and read back every option it set (${said(reply)})`).toBe('PASS');
  const evidence = field(reply['oracle'], 'evidence');
  expect(typeof evidence === 'string' && existsSync(evidence), `${what}: the lane kept the importer's reply as evidence (${brief(reply['oracle'], 800)})`).toBe(true);
  return JSON.parse(readFileSync(evidence as string, 'utf8')) as JsonObject;
}
export const errorLines = (log: JsonValue | undefined): string[] => String(log ?? '').split('\n').filter((l) => /Error|ERROR|Traceback/.test(l));

export function emptyRunner(dir: string): string {
  const folder = join(dir, 'runner-holding-nothing');
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'serve.mjs'), [
    "import http from 'node:http';",
    "const server = http.createServer((req, res) => { res.setHeader('content-type', 'application/json');",
    "  if (req.method === 'GET' && req.url === '/report') { res.end(JSON.stringify({ weights: [], capabilities: [] })); return; }",
    "  res.statusCode = 404; res.end(JSON.stringify({ error: `this runner holds no tool at ${req.url}` })); });",
    "server.listen(Number(process.env.PORT ?? 0), '127.0.0.1', () => console.log(`listening http://127.0.0.1:${server.address().port}`));",
    '',
  ].join('\n'));
  return folder;
}
