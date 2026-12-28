import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, afterEach, expect } from 'vitest';
import { writeGlb } from '../../1984-redraft-a/fixtures.ts';
import { KHRONOS_CACHE, blocked, encodePng, isObject, arr, num, obj, shown, sha256, type JsonObject, type JsonValue } from '../../428/helpers.ts';
import { MODELS, type Model, type Pin } from './samples.ts';

for (const key of Object.keys(process.env)) if (/^GIT_/.test(key)) delete process.env[key];

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
export const TIMEOUT = 3_600_000;
export const AC = { 5: 'AC5 #125.71e60e06', 18: 'AC18 #125.46a2224d' } as const;
export const KHRONOS_COMMIT = 'edc7c9e67c639d230715049ee31f9a96a6babbbe';
export const FIXTURE_LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: '#125 acceptance fixture' };

const TARGET = join(REPO, 'target');
function buildEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('GIT_')) env[k] = v;
  return { ...env, PATH: `/opt/homebrew/opt/rustup/bin:${process.env['PATH'] ?? '/usr/bin:/bin'}`, CARGO_TARGET_DIR: TARGET, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', DEEP_LEASE_WAIT: '60' };
}
export function useGpu(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-125-bin-'));
    const args = ['cargo', 'build', '--locked', '--bin', 'deep-gpu'];
    const run = spawnSync(join(REPO, 'scripts', 'lease'), args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: buildEnv() });
    if (run.error) error = `scripts/lease ${args.join(' ')} could not run: ${run.error.message}`;
    else if (run.status !== 0) error = `BLOCKED: scripts/lease ${args.join(' ')} exits ${String(run.status)}: ${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download/.test(l)).join('\n').slice(-3000)}`;
    else copyFileSync(join(TARGET, 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => { expect(error, 'deep-gpu builds under scripts/lease').toBe(''); return join(dir, 'deep-gpu'); };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-125-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

async function pinnedBytes(path: string, pin: Pin): Promise<Buffer> {
  const file = join(KHRONOS_CACHE, pin.sha256);
  if (existsSync(file)) { const bytes = readFileSync(file); if (sha256(bytes) === pin.sha256) return bytes; }
  const url = `https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/${KHRONOS_COMMIT}/${encodeURI(path)}`;
  let bytes: Buffer;
  try {
    const response = await fetch(url);
    if (!response.ok) return blocked(`fetching ${path} at ${KHRONOS_COMMIT.slice(0, 10)} answered HTTP ${response.status}`, `reach ${url}`);
    bytes = Buffer.from(await response.arrayBuffer());
  } catch (e) {
    return blocked(`${path} isn't cached and the network is unreachable (${(e as Error).message})`, `run once with the network, or place the file at ${file}`);
  }
  expect(sha256(bytes), `${path} at ${KHRONOS_COMMIT.slice(0, 10)} has its pinned SHA-256`).toBe(pin.sha256);
  expect(bytes.length, `${path} has its pinned size`).toBe(pin.size);
  mkdirSync(KHRONOS_CACHE, { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, bytes);
  renameSync(temp, file);
  return bytes;
}
export interface Placed { model: Model; sha: string; path: string; files: Record<string, Buffer> }
export async function placeModel(model: Model, dir: string): Promise<Placed> {
  const at = join(dir, 'models', model.name);
  const files: Record<string, Buffer> = {};
  for (const [rel, pin] of Object.entries(model.files)) {
    const bytes = await pinnedBytes(`Models/${model.name}/${model.variant}/${rel}`, pin);
    mkdirSync(dirname(join(at, rel)), { recursive: true });
    writeFileSync(join(at, rel), bytes);
    files[rel] = bytes;
  }
  return { model, sha: model.files[model.main]!.sha256, path: join(at, model.main), files };
}

export const meshesPlacedTwice = (p: Placed): boolean => {
  const main = p.files[p.model.main]!;
  const json = (p.model.variant === 'glTF-Binary' ? JSON.parse(main.subarray(20, 20 + main.readUInt32LE(12)).toString('utf8')) : JSON.parse(main.toString('utf8'))) as { nodes?: { mesh?: number }[] };
  const placed = new Map<number, number>();
  for (const n of json.nodes ?? []) if (typeof n.mesh === 'number') placed.set(n.mesh, (placed.get(n.mesh) ?? 0) + 1);
  return [...placed.values()].some((v) => v > 1);
};

const VALIDATOR = { version: '2.0.0-dev.3.10', integrity: 'sha512-odJ4k0tRkGXiDGn78yDBg+fBbAIvBnXxh3RwAta0emSxGtyagFE8B4xELB1oYe3S5RD8Ci3uZAsZaascH2LAEQ==' };
type Validator = { validateBytes: (b: Uint8Array, o?: object) => Promise<{ info?: Record<string, unknown> }> };
async function khronosValidator(): Promise<Validator> {
  const dir = join(homedir(), '.cache', 'deepbuild-acceptance', `gltf-validator-${VALIDATOR.version}`);
  if (!existsSync(join(dir, 'package', 'package.json'))) {
    const url = `https://registry.npmjs.org/gltf-validator/-/gltf-validator-${VALIDATOR.version}.tgz`;
    let got: Buffer;
    try { got = Buffer.from(await (await fetch(url)).arrayBuffer()); } catch (e) { return blocked(`the Khronos glTF Validator isn't cached and ${url} can't be reached (${(e as Error).message})`, 'run once with the network'); }
    const integrity = `sha512-${createHash('sha512').update(got).digest('base64')}`;
    expect(integrity, `the Khronos glTF Validator ${VALIDATOR.version} fetched from ${url} has its pinned integrity`).toBe(VALIDATOR.integrity);
    const staging = `${dir}.${process.pid}`;
    mkdirSync(staging, { recursive: true });
    writeFileSync(join(staging, 'validator.tgz'), got);
    const tar = spawnSync('tar', ['-xzf', 'validator.tgz'], { cwd: staging, encoding: 'utf8' });
    expect(tar.status, `the validator's tarball unpacks: ${tar.stderr}`).toBe(0);
    renameSync(staging, dir);
  }
  return createRequire(join(dir, 'package', 'package.json'))('./') as Validator;
}

export interface Counts { triangles: number; vertices: number; uv_sets: number; materials: number; animations: number }
export async function validatorCounts(p: Placed): Promise<Counts> {
  const v = await khronosValidator();
  const report = await v.validateBytes(new Uint8Array(p.files[p.model.main]!), {
    uri: p.model.main,
    externalResourceFunction: (uri: string) => {
      const bytes = p.files[posix.normalize(decodeURIComponent(uri))];
      return bytes ? Promise.resolve(new Uint8Array(bytes)) : Promise.reject(Error(`${p.model.name} names ${uri}, which isn't pinned`));
    },
  });
  const info = report.info ?? {};
  const n = (k: string): number => { expect(typeof info[k], `the validator's info for ${p.model.name} holds ${k}`).toBe('number'); return info[k] as number; };
  return { triangles: n('totalTriangleCount'), vertices: n('totalVertexCount'), uv_sets: n('maxUVs'), materials: n('materialCount'), animations: n('animationCount') };
}

export function countFailures(name: string, entry: JsonObject, want: Counts): string[] {
  if (entry['code'] !== undefined) return [`${name}: the probe refused it (${String(entry['code'])} at ${String(entry['path'])}: ${String(entry['what'])}), so it gives no counts`];
  if (!isObject(entry['probe']) || !isObject(entry['probe']['mesh'])) return [`${name}: the probe's entry holds no probe.mesh: ${shown(entry)}`];
  const mesh = entry['probe']['mesh'];
  const failures: string[] = [];
  const same = (field: string, got: JsonValue | undefined, wanted: number, from: string): void => {
    if (got !== wanted) failures.push(`${name}: ${field} is ${JSON.stringify(got)}, the validator's ${from} is ${wanted}`);
  };
  same('probe.mesh.triangles', mesh['triangles'], want.triangles, 'totalTriangleCount');
  same('probe.mesh.vertices', mesh['vertices'], want.vertices, 'totalVertexCount');
  same('probe.mesh.uv_sets', mesh['uv_sets'], want.uv_sets, 'maxUVs');
  same('probe.mesh.materials', mesh['materials'], want.materials, 'materialCount');
  same('materials', entry['materials'], want.materials, 'materialCount');
  same('probe.mesh.animations (its length)', Array.isArray(mesh['animations']) ? mesh['animations'].length : mesh['animations'], want.animations, 'animationCount');
  same('animations', entry['animations'], want.animations, 'animationCount');
  return failures;
}

export interface Probed { entries: Map<string, JsonObject> }
export function probeEntries(replies: JsonObject[], placed: Placed[]): Map<string, JsonObject> {
  const entries = new Map<string, JsonObject>();
  replies.forEach((reply, i) => {
    const what = `the probe of ${placed[i]!.model.name}`;
    expect(reply['code'], `${what} was answered, not refused: ${shown(reply)}`).toBeUndefined();
    const probes = arr(reply['probes'], `${what}: probes`);
    expect(probes.length, `${what}: one entry for its one file`).toBe(1);
    const entry = obj(probes[0], `${what}: probes[0]`);
    expect(entry['sha256'], `${what}: the entry is the file's`).toBe(placed[i]!.sha);
    entries.set(placed[i]!.model.name, entry);
  });
  return entries;
}

export { MODELS, num, type Model };

export type V3 = [number, number, number];
export interface Part { positions: number[]; normals: number[]; uvs: number[]; indices: number[] }
const toSrgb = (c: number): number => Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055));
export const srgb = (linear: readonly number[]): [number, number, number] => [toSrgb(linear[0]!), toSrgb(linear[1]!), toSrgb(linear[2]!)];
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function mapPng(width: number, height: number, at: (x: number, y: number) => readonly number[]): Buffer {
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const c = at(x, y); const o = (y * width + x) * 4; rgba[o] = c[0]!; rgba[o + 1] = c[1]!; rgba[o + 2] = c[2]!; rgba[o + 3] = 255; }
  return encodePng({ width, height, rgba, channels: 4 });
}

export function texturedGlb(name: string, part: Part, png: Buffer, generator: string): Buffer {
  const pos = Buffer.from(new Float32Array(part.positions).buffer);
  const nrm = Buffer.from(new Float32Array(part.normals).buffer);
  const uv = Buffer.from(new Float32Array(part.uvs).buffer);
  const idx = Buffer.from(new Uint32Array(part.indices).buffer);
  const pad = (b: Buffer): Buffer => (b.length % 4 ? Buffer.concat([b, Buffer.alloc(4 - (b.length % 4))]) : b);
  const chunks = [pos, nrm, uv, idx, pad(png)];
  const views: JsonObject[] = [];
  let offset = 0;
  chunks.forEach((c, i) => { views.push({ buffer: 0, byteOffset: offset, byteLength: i === 4 ? png.length : c.length, ...(i < 3 ? { target: 34962 } : i === 3 ? { target: 34963 } : {}) }); offset += c.length; });
  const count = part.positions.length / 3;
  const lo = [0, 1, 2].map((k) => Math.min(...part.positions.filter((_, i) => i % 3 === k)));
  const hi = [0, 1, 2].map((k) => Math.max(...part.positions.filter((_, i) => i % 3 === k)));
  const json: JsonObject = {
    asset: { version: '2.0', generator }, scene: 0, scenes: [{ nodes: [0] }],
    nodes: [{ name, mesh: 0 }],
    meshes: [{ name, primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0 }] }],
    materials: [{ name: `${name}-paint`, pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.8 } }],
    textures: [{ sampler: 0, source: 0 }], samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 33071 }],
    images: [{ name: `${name}-base-color`, bufferView: 4, mimeType: 'image/png' }],
    accessors: [
      { bufferView: 0, componentType: 5126, count, type: 'VEC3', min: lo, max: hi },
      { bufferView: 1, componentType: 5126, count, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count, type: 'VEC2' },
      { bufferView: 3, componentType: 5125, count: part.indices.length, type: 'SCALAR' },
    ],
    bufferViews: views, buffers: [{ byteLength: offset }],
  };
  return writeGlb(json, Buffer.concat(chunks));
}

export function uvSphere(rings: number, segments: number): Part {
  const part: Part = { positions: [], normals: [], uvs: [], indices: [] };
  for (let r = 0; r <= rings; r++) for (let s = 0; s <= segments; s++) {
    const th = (Math.PI * r) / rings; const ph = (2 * Math.PI * s) / segments;
    const n = [Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph)];
    part.positions.push(...n); part.normals.push(...n); part.uvs.push(s / segments, r / rings);
  }
  const row = segments + 1;
  for (let r = 0; r < rings; r++) for (let s = 0; s < segments; s++) {
    const a = r * row + s; const b = a + row;
    if (r > 0) part.indices.push(a, b, a + 1);
    if (r < rings - 1) part.indices.push(a + 1, b, b + 1);
  }
  return part;
}

export interface Box { centre: V3; size: V3; cells: { front: number; back: number; top: number; bottom: number; side: number } }
export const ATLAS_CELLS = 4;
export function boxes(list: Box[], atlas: number): Part {
  const part: Part = { positions: [], normals: [], uvs: [], indices: [] };
  const faces: { n: V3; u: V3; v: V3; cell: keyof Box['cells'] }[] = [
    { n: [0, 0, 1], u: [1, 0, 0], v: [0, -1, 0], cell: 'front' }, { n: [0, 0, -1], u: [-1, 0, 0], v: [0, -1, 0], cell: 'back' },
    { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, 1], cell: 'top' }, { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, -1], cell: 'bottom' },
    { n: [1, 0, 0], u: [0, 0, -1], v: [0, -1, 0], cell: 'side' }, { n: [-1, 0, 0], u: [0, 0, 1], v: [0, -1, 0], cell: 'side' },
  ];
  const inset = 2 / atlas;
  for (const b of list) for (const f of faces) {
    const base = part.positions.length / 3;
    const cell = b.cells[f.cell];
    const cu = (cell % ATLAS_CELLS) / ATLAS_CELLS; const cv = Math.floor(cell / ATLAS_CELLS) / ATLAS_CELLS;
    for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      const p = [0, 1, 2].map((k) => b.centre[k]! + (f.n[k]! + su * f.u[k]! + sv * f.v[k]!) * b.size[k]! / 2);
      part.positions.push(...p); part.normals.push(...f.n);
      part.uvs.push(cu + inset + ((su + 1) / 2) * (1 / ATLAS_CELLS - 2 * inset), cv + inset + ((sv + 1) / 2) * (1 / ATLAS_CELLS - 2 * inset));
    }
    part.indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
  return part;
}
