import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect } from 'vitest';
import { LICENSES, assetEntry, runShow, seed, type JsonObject, type JsonValue } from '../../1729/helpers.ts';
import { readGlb, validate } from '../../1984-redraft-a/gltf.ts';

for (const key of Object.keys(process.env)) if (/^GIT_/.test(key)) delete process.env[key];

export const AC = {
  3: 'AC3 #434.140453bf',
  7: 'AC7 #434.25910af4',
  8: 'AC8 #434.cfa6c007',
  9: 'AC9 #434.cc40c07c',
} as const;

export const TIMEOUT = 3_600_000;
export const VALIDATOR_TOOL = 'gltf-validator@2.0.0-dev.3.10';

export type Planted = 'meshopt_one_step_off' | 'teeth_without_targets' | 'shares_matching_mesh' | 'drops_volume';

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const shown = (v: JsonValue | undefined, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${shown(v)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${shown(v)}`).toBe(true);
  return v as JsonValue[];
}

export const camera = (position: number[], target: number[]): JsonObject => ({ kind: 'camera@1', params: { projection: 'perspective', position, target, fov: 50 } });
export const SUN: JsonObject = { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1] }, at: { rot: [-40, 25, 0] } };
export const meshAsset = (sha: string, pos: number[] = [0, 0, 0]): JsonObject => ({ kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, at: { pos } });

export interface Scene { title: string; items: Record<string, JsonObject>; meshes?: Record<string, Buffer> }

const DOC = '01JB0434D00000000000000002';
const YOU = { pid: 3002, start: 3_000 };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 },
];

function payloadOf(store: string, s: Scene): JsonObject {
  const items: JsonObject = {};
  const assets: JsonObject = {};
  let k = 0;
  for (const [id, item] of Object.entries(s.items)) items[id] = { id, name: id, order: `a${String(k++).padStart(3, '0')}`, ...item };
  for (const [id, bytes] of Object.entries(s.meshes ?? {})) {
    const sha = seed(store, bytes);
    assets[id] = assetEntry(sha, 'mesh', LICENSES.made);
    items[id] = { id, name: id, order: `a${String(k++).padStart(3, '0')}`, ...meshAsset(sha) };
  }
  return {
    format: 1, id: 'geometry-434', profile: 'scene', title: s.title, description: `${s.title}: a #434 acceptance fixture.`, size: [640, 360], camera: 'cam',
    transport: { span: '2s' }, requires: { modules: { scene3d: '^1' } }, ...(Object.keys(assets).length ? { assets } : {}), items,
  };
}

export interface Exported { reply: JsonObject; out: string; files: Record<string, string> }
export function exportScene(show: string, store: string, dir: string, s: Scene, gltf: JsonObject, planted?: Planted): Exported {
  const out = join(dir, 'scene.glb');
  const outputs = isObject(gltf['outputs']) ? gltf['outputs'] : {};
  const files: Record<string, string> = {};
  for (const [name, o] of Object.entries(outputs)) if (isObject(o)) files[name] = String(o['file']);
  const scenario: JsonObject = {
    evidence: store, sessions: {}, processes: PROCESSES, panels: { main: { rect: [0, 0, 1920, 1080] } }, docs: { [DOC]: { panel: 'main' } }, ...(planted ? { planted } : {}),
    calls: [
      { call: 'deep show', peer: YOU, doc: DOC, document: payloadOf(store, s), include: ['issues'] },
      { call: 'export', doc: DOC, out, video: { codec: 'gltf' }, range: { still: { t: 0 } }, gltf },
    ],
  };
  const [presented, reply] = runShow(show, scenario, `${s.title}${planted ? ` under ${planted}` : ''}`);
  expect(presented!['outcome'], `${s.title} is presented by deep show before its export: ${shown(presented)}`).toBe('presented');
  return { reply: reply!, out, files };
}

export function receiptOf(e: Exported, what: string): JsonObject {
  expect(e.reply['outcome'], `${what} is exported: ${shown(e.reply, 4000)}`).toBe('exported');
  const receipt = obj(e.reply['receipt'], `${what}: receipt`);
  const files = obj(receipt['files'], `${what}: receipt.files`);
  expect(files[basename(e.out)], `${what}: receipt.files names ${basename(e.out)} by the SHA-256 of the file written there`).toBe(sha256(readFileSync(e.out)));
  return receipt;
}

export function validatedBeforeCompression(e: Exported, receipt: JsonObject, what: string): void {
  const v = obj(receipt['validator'], `${what}: receipt.validator`);
  expect(v['tool'], `${what}: the validator is the pinned release`).toBe(VALIDATOR_TOOL);
  expect(v['errors'], `${what}: the validator reports no errors`).toBe(0);
  expect(v['file'], `${what}: the validator read the uncompressed file at out`).toBe(sha256(readFileSync(e.out)));
}

export interface Issue { code: string; ids: string[]; raw: JsonObject }
export function failedIssues(e: Exported, code: string, what: string): Issue[] {
  expect(e.reply['outcome'], `${what} fails its export: ${shown(e.reply, 4000)}`).toBe('failed');
  expect(e.reply['code'], `${what} fails ${code}: ${shown(e.reply, 4000)}`).toBe(code);
  const leftOver = [e.out, ...Object.values(e.files)].filter((f) => existsSync(f));
  expect(leftOver, `${what} writes no file at out or at any output`).toEqual([]);
  return arr(e.reply['issues'], `${what}: issues`).map((v, i) => {
    const o = obj(v, `${what}: issues[${i}]`);
    return { code: String(o['code']), ids: Array.isArray(o['ids']) ? o['ids'].map(String) : [], raw: o };
  });
}

export async function validatorErrors(bytes: Buffer): Promise<string[]> {
  const v = await validate(bytes);
  return v.messages.filter((m) => m['severity'] === 0).map((m) => `${String(m['code'])} at ${String(m['pointer'])}: ${String(m['message'])}`);
}

type Json = { [key: string]: any };
const MESHOPT = { version: '1.3.0', integrity: 'sha512-2oZqMAcEEiCtXWUjIGtZ71oPx1B0ZxYGTqIKsXB1wzWFhleNsCFxQuUJzgCV706bRcwPWtMGf1odmQvAcqKkIw==' };
interface Decoder { ready: Promise<void>; decodeGltfBuffer: (target: Uint8Array, count: number, size: number, source: Uint8Array, mode: string, filter?: string) => void }
let decoder: Promise<Decoder> | undefined;
async function loadDecoder(): Promise<Decoder> {
  const dir = join(homedir(), '.cache', 'deepbuild-acceptance', `meshoptimizer-${MESHOPT.version}`);
  const tgz = join(dir, 'meshoptimizer.tgz');
  const integrity = (b: Buffer): string => `sha512-${createHash('sha512').update(b).digest('base64')}`;
  if (!existsSync(tgz) || integrity(readFileSync(tgz)) !== MESHOPT.integrity) {
    let bytes: Buffer;
    try {
      bytes = Buffer.from(await (await fetch(`https://registry.npmjs.org/meshoptimizer/-/meshoptimizer-${MESHOPT.version}.tgz`)).arrayBuffer());
    } catch (err) { throw Error(`BLOCKED: meshoptimizer ${MESHOPT.version} couldn't be fetched from npm: ${err instanceof Error ? err.message : String(err)}`); }
    if (integrity(bytes) !== MESHOPT.integrity) throw Error(`BLOCKED: the fetched meshoptimizer ${MESHOPT.version} isn't ${MESHOPT.integrity}`);
    mkdirSync(dir, { recursive: true });
    writeFileSync(tgz, bytes);
  }
  const entry = join(dir, 'package', 'meshopt_decoder.mjs');
  if (!existsSync(entry)) {
    const tar = spawnSync('tar', ['-xzf', tgz, '-C', dir], { encoding: 'utf8' });
    if (tar.status !== 0) throw Error(`BLOCKED: meshoptimizer's package didn't unpack: ${tar.stderr}`);
  }
  const { MeshoptDecoder } = (await import(pathToFileURL(entry).href)) as { MeshoptDecoder: Decoder };
  await MeshoptDecoder.ready;
  return MeshoptDecoder;
}

export interface Gltf { json: Json; views: Buffer[] }
export async function openGlb(bytes: Buffer): Promise<Gltf> {
  const g = readGlb(bytes);
  const views: Buffer[] = [];
  for (const [i, v] of ((g.json['bufferViews'] ?? []) as Json[]).entries()) {
    const packed = v['extensions']?.['EXT_meshopt_compression'] as Json | undefined;
    if (packed) {
      decoder ??= loadDecoder();
      const d = await decoder;
      const target = new Uint8Array(packed['count'] * packed['byteStride']);
      const source = g.bin.subarray(packed['byteOffset'] ?? 0, (packed['byteOffset'] ?? 0) + packed['byteLength']);
      if (packed['buffer'] !== 0) throw Error(`bufferView ${i}'s compressed data is in buffer ${packed['buffer']}, not the .glb's binary chunk`);
      d.decodeGltfBuffer(target, packed['count'], packed['byteStride'], new Uint8Array(source), packed['mode'], packed['filter'] ?? 'NONE');
      views.push(Buffer.from(target.buffer, target.byteOffset, target.byteLength));
      continue;
    }
    if (v['buffer'] !== 0 || g.json['buffers']?.[0]?.uri !== undefined) throw Error(`bufferView ${i} reads buffer ${v['buffer']}, not the .glb's own binary chunk`);
    views.push(g.bin.subarray(v['byteOffset'] ?? 0, (v['byteOffset'] ?? 0) + v['byteLength']));
  }
  return { json: g.json, views };
}

const WIDTH: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const BYTES: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
function component(b: Buffer, at: number, type: number, normalized: boolean): number {
  switch (type) {
    case 5120: return normalized ? Math.max(b.readInt8(at) / 127, -1) : b.readInt8(at);
    case 5121: return normalized ? b.readUInt8(at) / 255 : b.readUInt8(at);
    case 5122: return normalized ? Math.max(b.readInt16LE(at) / 32767, -1) : b.readInt16LE(at);
    case 5123: return normalized ? b.readUInt16LE(at) / 65535 : b.readUInt16LE(at);
    case 5125: return b.readUInt32LE(at);
    case 5126: return b.readFloatLE(at);
    default: throw Error(`componentType ${type} isn't glTF's`);
  }
}
export function accessorValues(g: Gltf, index: number): number[] {
  const a = g.json['accessors'][index] as Json;
  if (a['sparse']) throw Error(`accessor ${index} is sparse, which this reader doesn't decode`);
  const width = WIDTH[a['type']]!;
  if (typeof a['bufferView'] !== 'number') return new Array<number>(a['count'] * width).fill(0);
  const view = g.views[a['bufferView']]!;
  const size = BYTES[a['componentType']]!;
  const stride = g.json['bufferViews'][a['bufferView']]['byteStride'] ?? width * size;
  const out: number[] = [];
  for (let e = 0; e < a['count']; e++) for (let c = 0; c < width; c++) out.push(component(view, (a['byteOffset'] ?? 0) + e * stride + c * size, a['componentType'], a['normalized'] === true));
  return out;
}

export interface Primitive { indices: number[]; attributes: Record<string, number[]>; targets: Record<string, number[]>[] }
export interface Shape { attributes: string[]; targets: string[][] }
export function primitiveOf(g: Gltf, mesh: number, prim: number, shape: Shape): Primitive {
  const p = g.json['meshes'][mesh]['primitives'][prim] as Json;
  const read = (i: number | undefined, name: string): number[] => {
    if (typeof i !== 'number') throw Error(`mesh ${mesh} primitive ${prim} carries no ${name}`);
    return accessorValues(g, i);
  };
  const positions = read(p['attributes']['POSITION'], 'POSITION');
  return {
    indices: typeof p['indices'] === 'number' ? accessorValues(g, p['indices']) : Array.from({ length: positions.length / 3 }, (_, i) => i),
    attributes: Object.fromEntries(shape.attributes.map((n) => [n, read(p['attributes'][n], n)])),
    targets: shape.targets.map((names, k) => Object.fromEntries(names.map((n) => [n, read(p['targets']?.[k]?.[n], `targets/${k}/${n}`)]))),
  };
}
export function shapeOf(g: Gltf, mesh: number, prim: number): Shape {
  const p = g.json['meshes'][mesh]['primitives'][prim] as Json;
  return { attributes: Object.keys(p['attributes']).sort(), targets: ((p['targets'] ?? []) as Json[]).map((t) => Object.keys(t).sort()) };
}

const f32 = (values: number[]): Buffer => Buffer.from(new Float32Array(values).buffer);
const named = (name: string): Buffer => Buffer.concat([Buffer.from(name, 'utf8'), Buffer.from([0])]);
export function geometryHash(p: Primitive): string {
  const h = createHash('sha256');
  h.update(Buffer.from(new Uint32Array(p.indices).buffer));
  for (const name of Object.keys(p.attributes).sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)))) h.update(named(name)).update(f32(p.attributes[name]!));
  p.targets.forEach((t, k) => {
    for (const name of Object.keys(t).sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)))) h.update(named(`targets/${k}/${name}`)).update(f32(t[name]!));
  });
  return h.digest('hex');
}

export function meshNodesOf(g: Gltf, item: string): { node: number; mesh: number }[] {
  return ((g.json['nodes'] ?? []) as Json[]).flatMap((n, node) => (typeof n['mesh'] === 'number' && (n['name'] === item || String(n['name'] ?? '').startsWith(`${item}#`)) ? [{ node, mesh: n['mesh'] as number }] : []));
}
