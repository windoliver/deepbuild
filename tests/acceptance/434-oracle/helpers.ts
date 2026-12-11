import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { brief, isObject, putEvidence, run, sha256, type JsonObject, type JsonValue } from '../1938/helpers.ts';
import { blocked } from '../423/helpers.ts';
import { CAMERA, exportScenario, readGlb, sceneOf, validate, type Gltf, type Planted as ExportPlanted, type ValidatorReading } from '../434/export/helpers.ts';

for (const key of Object.keys(process.env)) if (/^GIT_/.test(key)) delete process.env[key];

export const AC = {
  1: 'AC1 #434.f8285f6a',
  3: 'AC3 #434.140453bf',
  4: 'AC4 #434.e9cb8223',
  5: 'AC5 #434.cfc1af65',
  7: 'AC7 #434.25910af4',
  10: 'AC10 #434.81f19798',
  12: 'AC12 #434.f8e0a0c7',
} as const;
export const TIMEOUT = 3_600_000;
export const VALIDATOR_TOOL = 'gltf-validator@2.0.0-dev.3.10';

export type Planted = 'meshopt_one_step_off' | 'teeth_without_targets' | 'quaternion_wxyz' | 'instances_as_meshes';

export interface Pin { repo?: string; commit: string; path: string; sha256: string; size: number }
export const VALIDATOR_REPO = { repo: 'KhronosGroup/glTF-Validator', commit: '602c54043ba66856b2e68c40fdf2bced975cdb8a' };
export const SAMPLES_REPO = { repo: 'KhronosGroup/glTF-Sample-Assets', commit: 'edc7c9e67c639d230715049ee31f9a96a6babbbe' };
export const GENERATOR_REPO = { repo: 'KhronosGroup/glTF-Asset-Generator', commit: '3d99767e9a67fbfe109f0d298c1e8d909bcac9db' };

const CACHE = join(homedir(), '.cache', 'deepbuild-acceptance', 'upstream');
const cachePath = (pin: Pin): string => join(CACHE, pin.sha256);
function fromCache(pin: Pin): Buffer | undefined {
  if (!existsSync(cachePath(pin))) return undefined;
  const bytes = readFileSync(cachePath(pin));
  return sha256(bytes) === pin.sha256 && bytes.length === pin.size ? bytes : undefined;
}
async function download(url: string): Promise<Buffer | string> {
  try {
    const response = await fetch(url);
    if (!response.ok) return `HTTP ${response.status}`;
    return Buffer.from(await response.arrayBuffer());
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}
export async function upstreamFile(pin: Pin, unblock?: string): Promise<Buffer> {
  const cached = fromCache(pin);
  if (cached) return cached;
  const place = `place the file whose SHA-256 is ${pin.sha256} (${pin.size} bytes) at ${cachePath(pin).replace(homedir(), '~')}`;
  if (!pin.repo) return blocked(`${pin.path} at ${pin.commit.slice(0, 10)} is held in the upstream's large-file store, which neither its public mirror nor its own host serves to an automated fetch`, unblock ?? place);
  const url = `https://raw.githubusercontent.com/${pin.repo}/${pin.commit}/${pin.path}`;
  const got = await download(url);
  if (typeof got === 'string') return blocked(`${pin.path} at ${pin.commit.slice(0, 10)} isn't cached and ${url} answered ${got}`, `run once with the network, or ${place}`);
  if (sha256(got) !== pin.sha256 || got.length !== pin.size) return blocked(`${url} gives ${got.length} bytes hashing to ${sha256(got)}, not the pinned ${pin.sha256}`, place);
  mkdirSync(CACHE, { recursive: true });
  const temp = `${cachePath(pin)}.${process.pid}`;
  writeFileSync(temp, got);
  renameSync(temp, cachePath(pin));
  return got;
}
export const upstreamJson = async (pin: Pin): Promise<JsonObject> => JSON.parse((await upstreamFile(pin)).toString('utf8')) as JsonObject;

function chunk(type: number, body: Buffer, fill: number): Buffer {
  const padded = body.length % 4 ? Buffer.concat([body, Buffer.alloc(4 - (body.length % 4), fill)]) : body;
  const head = Buffer.alloc(8);
  head.writeUInt32LE(padded.length, 0);
  head.writeUInt32LE(type, 4);
  return Buffer.concat([head, padded]);
}
export function glb(json: JsonObject, bin: Buffer = Buffer.alloc(0)): Buffer {
  const chunks = [chunk(0x4e4f534a, Buffer.from(JSON.stringify(json), 'utf8'), 0x20), ...(bin.length ? [chunk(0x004e4942, bin, 0)] : [])];
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + chunks.reduce((n, c) => n + c.length, 0), 8);
  return Buffer.concat([header, ...chunks]);
}
type Json = { [key: string]: any };
export function packGltf(source: JsonObject, bin: Buffer, images: Record<string, Buffer> = {}): Buffer {
  const json = structuredClone(source) as Json;
  const parts: Buffer[] = [bin];
  let at = bin.length;
  for (const image of (json['images'] ?? []) as Json[]) {
    if (typeof image['uri'] !== 'string') continue;
    const bytes = images[image['uri']];
    if (!bytes) throw Error(`the case names an image ${image['uri']} the test didn't fetch`);
    const pad = (4 - (at % 4)) % 4;
    parts.push(Buffer.alloc(pad));
    at += pad;
    json['bufferViews'].push({ buffer: 0, byteOffset: at, byteLength: bytes.length });
    image['bufferView'] = json['bufferViews'].length - 1;
    image['mimeType'] ??= 'image/png';
    delete image['uri'];
    parts.push(bytes);
    at += bytes.length;
  }
  if (Array.isArray(json['buffers']) && json['buffers'][0]) {
    delete json['buffers'][0]['uri'];
    json['buffers'][0]['byteLength'] = at;
  }
  return glb(json, Buffer.concat(parts));
}
export function withoutTextures(source: JsonObject): JsonObject {
  const json = structuredClone(source) as Json;
  for (const key of ['images', 'textures', 'samplers']) delete json[key];
  for (const m of (json['materials'] ?? []) as Json[]) {
    for (const key of ['normalTexture', 'occlusionTexture', 'emissiveTexture']) delete m[key];
    for (const key of ['baseColorTexture', 'metallicRoughnessTexture']) delete m['pbrMetallicRoughness']?.[key];
  }
  return json as JsonObject;
}

const CREDITED: JsonObject = { id: 'CC-BY-4.0', terms: 'https://creativecommons.org/licenses/by/4.0/legalcode', shareable: true, credit: 'Upstream glTF test cases pinned by commit (README: Sources), read by the #434 Oracle lane' };
export interface Asset { item: string; bytes: Buffer; pos?: number[] }
export function assetsDoc(id: string, assets: Asset[], items: Record<string, JsonObject> = {}, evidence: string): JsonObject {
  const placed: Record<string, JsonObject> = { cam: CAMERA, ...items };
  const entries: JsonObject = {};
  for (const a of assets) {
    const sha = putEvidence(evidence, a.bytes);
    entries[a.item] = { sha256: sha, kind: 'mesh', license: CREDITED };
    placed[a.item] = { kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, at: { pos: a.pos ?? [0, 0, 0] } };
  }
  return sceneOf(id, placed, Object.keys(entries).length ? { assets: entries } : {});
}

export interface Exported { reply: JsonObject; out: string; files: string[] }
export function exportOnce(show: string, evidence: string, document: JsonObject, gltf: JsonObject, planted?: Planted): Exported {
  const out = join(evidence, 'oracle.glb');
  const files = [out, ...Object.values(isObject(gltf['outputs']) ? gltf['outputs'] : {}).flatMap((o) => (isObject(o) && typeof o['file'] === 'string' ? [o['file']] : []))];
  const replies = run(show, exportScenario(evidence, document, [{ out, gltf }], planted as ExportPlanted | undefined));
  expect(replies[0]!['outcome'], `${String(document['id'])} is presented for its export: ${brief(replies[0])}`).toBe('presented');
  return { reply: replies[1]!, out, files };
}
export function exportedFile(e: Exported, what: string): Buffer {
  expect(e.reply['outcome'], `${what} is exported: ${brief(e.reply, 3000)}`).toBe('exported');
  expect(existsSync(e.out), `${what}: the export wrote its file`).toBe(true);
  const bytes = readFileSync(e.out);
  const receipt = e.reply['receipt'];
  expect(isObject(receipt) && isObject(receipt['files']) ? Object.values(receipt['files']) : [], `${what}: receipt.files names the written file by its SHA-256`).toContain(sha256(bytes));
  return bytes;
}
export const receiptOf = (e: Exported): JsonObject => (isObject(e.reply['receipt']) ? e.reply['receipt'] : {});

export async function rejection(e: Exported, codes: string[], subject: RegExp, upstreamFailures: (file: Buffer) => Promise<string[]> | string[]): Promise<string[]> {
  if (e.reply['outcome'] === 'failed') {
    const problems: string[] = [];
    const left = e.files.filter((f) => existsSync(f));
    if (left.length) problems.push(`the failed export left ${left.length} file(s) behind`);
    if (!codes.includes(String(e.reply['code']))) problems.push(`the export failed ${String(e.reply['code'])}, not ${codes.join(' or ')}`);
    const issues = (Array.isArray(e.reply['issues']) ? e.reply['issues'] : []).filter(isObject);
    if (!issues.some((i) => subject.test(JSON.stringify(i)))) problems.push(`no issue names ${String(subject)}: ${brief(issues as JsonValue, 2500)}`);
    return problems;
  }
  if (e.reply['outcome'] === 'exported' && existsSync(e.out)) {
    const failures = await upstreamFailures(readFileSync(e.out));
    return failures.length ? [] : ['the planted export was answered exported and its file passes the upstream assertion'];
  }
  return [`the planted export is neither failed nor exported with a file: ${brief(e.reply, 2000)}`];
}

export async function pinnedValidator(bytes: Buffer, uri: string): Promise<ValidatorReading> {
  return validate(bytes, uri);
}
export const errorsOf = (r: ValidatorReading): JsonObject[] => r.messages.filter((m) => m['severity'] === 0);

export interface Decoded { json: Json; read: (accessor: number) => number[] }
const WIDTH: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const BYTES: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
function component(b: Buffer, at: number, type: number, normalized: boolean): number {
  switch (type) {
    case 5120: return normalized ? Math.max(b.readInt8(at) / 127, -1) : b.readInt8(at);
    case 5121: return normalized ? b.readUInt8(at) / 255 : b.readUInt8(at);
    case 5122: return normalized ? Math.max(b.readInt16LE(at) / 32767, -1) : b.readInt16LE(at);
    case 5123: return normalized ? b.readUInt16LE(at) / 65535 : b.readUInt16LE(at);
    case 5125: return b.readUInt32LE(at);
    default: return b.readFloatLE(at);
  }
}
export function decodedOf(g: Gltf | { json: Json; bin: Buffer }, views?: Buffer[]): Decoded {
  const json = g.json as Json;
  const view = (i: number): Buffer => views?.[i] ?? g.bin.subarray(json['bufferViews'][i]['byteOffset'] ?? 0, (json['bufferViews'][i]['byteOffset'] ?? 0) + json['bufferViews'][i]['byteLength']);
  const strided = (i: number, offset: number, count: number, width: number, type: number, normalized: boolean): number[] => {
    const v = view(i);
    const size = BYTES[type]!;
    const stride = json['bufferViews'][i]['byteStride'] ?? width * size;
    const out: number[] = [];
    for (let e = 0; e < count; e++) for (let c = 0; c < width; c++) out.push(component(v, offset + e * stride + c * size, type, normalized));
    return out;
  };
  const read = (index: number): number[] => {
    const a = json['accessors'][index] as Json;
    const width = WIDTH[a['type']]!;
    const out = typeof a['bufferView'] === 'number' ? strided(a['bufferView'], a['byteOffset'] ?? 0, a['count'], width, a['componentType'], a['normalized'] === true) : new Array<number>(a['count'] * width).fill(0);
    const sparse = a['sparse'] as Json | undefined;
    if (sparse) {
      const at = strided(sparse['indices']['bufferView'], sparse['indices']['byteOffset'] ?? 0, sparse['count'], 1, sparse['indices']['componentType'], false);
      const values = strided(sparse['values']['bufferView'], sparse['values']['byteOffset'] ?? 0, sparse['count'], width, a['componentType'], a['normalized'] === true);
      at.forEach((v, k) => { for (let c = 0; c < width; c++) out[v * width + c] = values[k * width + c]!; });
    }
    return out;
  };
  return { json, read };
}
export const readDecoded = (bytes: Buffer, what: string): Decoded => decodedOf(readGlb(bytes, what));

export function boundsOf(values: number[], width: number, digits = 3): { min: number[]; max: number[] } {
  const min = new Array<number>(width).fill(Infinity);
  const max = new Array<number>(width).fill(-Infinity);
  for (let i = 0; i < values.length; i++) { min[i % width] = Math.min(min[i % width]!, values[i]!); max[i % width] = Math.max(max[i % width]!, values[i]!); }
  const round = (v: number): number => Number(v.toFixed(digits)) + 0;
  return { min: min.map(round), max: max.map(round) };
}

export type M4 = number[];
export function multiply(a: M4, b: M4): M4 {
  const out = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r]! += a[k * 4 + r]! * b[c * 4 + k]!;
  return out;
}
export function trs(t: readonly number[] = [0, 0, 0], q: readonly number[] = [0, 0, 0, 1], s: readonly number[] = [1, 1, 1]): M4 {
  const [x, y, z, w] = q as [number, number, number, number];
  return [
    (1 - 2 * (y * y + z * z)) * s[0]!, 2 * (x * y + z * w) * s[0]!, 2 * (x * z - y * w) * s[0]!, 0,
    2 * (x * y - z * w) * s[1]!, (1 - 2 * (x * x + z * z)) * s[1]!, 2 * (y * z + x * w) * s[1]!, 0,
    2 * (x * z + y * w) * s[2]!, 2 * (y * z - x * w) * s[2]!, (1 - 2 * (x * x + y * y)) * s[2]!, 0,
    t[0]!, t[1]!, t[2]!, 1,
  ];
}
export const localOf = (n: Json): M4 => (Array.isArray(n['matrix']) ? (n['matrix'] as number[]) : trs(n['translation'], n['rotation'], n['scale']));
export const farthest = (a: M4, b: M4): number => Math.max(...a.map((v, i) => Math.abs(v - b[i]!)));

export { brief, isObject, sha256, type JsonObject, type JsonValue };
