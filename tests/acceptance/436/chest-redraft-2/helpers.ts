import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, expect } from 'vitest';
import { run } from '../../1938/helpers.ts';
import { decodeLevel0 } from '../../1914/images.ts';
import {
  arr, brief, exportReplies, isObject, obj, readGlb, receiptOf, sha256, transformPoint, worldMatrix,
  type Gltf, type GNode, type JsonObject, type JsonValue,
} from '../../434/export/helpers.ts';

export { arr, brief, isObject, obj, readGlb, sha256, type Gltf, type GNode, type JsonObject, type JsonValue };

export const HERE = dirname(fileURLToPath(import.meta.url));
export const TIMEOUT = 3_600_000;
export const AC = { 1: '#436.342bfa53', 4: '#436.304bfece', 5: '#436.f6b46e1f', 6: '#436.83ac3ec4', 10: '#436.b4fb0565' } as const;
export const INSTANCING = 'EXT_mesh_gpu_instancing';
const REGISTRY = 'profile.engine@1';
const GLTF_FORMATS = ['glb', 'gltf'];
const SHIPPED_IMPORTERS = ['gltf', 'godot', 'blender', 'unity', 'unreal'];

export function blocked(why: string): never {
  throw Error(`BLOCKED: ${why}; this is not a pass`);
}

export function useKeptFolder(): () => string {
  const made: string[] = [];
  afterAll(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = realpathSync(mkdtempSync(join(tmpdir(), 'deep-436-chest-'))); made.push(d); return d; };
}

export interface Profile { name: string; row: JsonObject }
export const at = (row: JsonValue | undefined, ...path: string[]): JsonValue | undefined => path.reduce<JsonValue | undefined>((v, k) => (isObject(v) ? v[k] : undefined), row);
export const refusesOf = (p: Profile): string[] => arr(at(p.row, 'geometry', 'refuses'), `profile ${p.name}'s geometry.refuses`).map(String);

function registryEntries(bin: string, evidence: string, cursor?: string): JsonValue[] {
  const [reply] = run(bin, { evidence, sessions: {}, processes: [], panels: {}, docs: {}, calls: [{ call: 'deep_kinds', op: 'list', registry: REGISTRY, ...(cursor ? { cursor } : {}) }] });
  const [row] = arr(reply!['registries'], 'deep_kinds\' registries');
  expect(row, `deep_kinds lists the registry ${REGISTRY}`).toBeDefined();
  const entries = arr(obj(row, REGISTRY)['entries'], `${REGISTRY}'s entries`);
  return typeof reply!['next'] === 'string' ? [...entries, ...registryEntries(bin, evidence, reply!['next'])] : entries;
}
export function shippedProfiles(bin: string, evidence: string): Profile[] {
  const listed = registryEntries(bin, evidence).map((e, i) => {
    const entry = obj(e, `entries[${i}]`);
    return { name: String(entry['name']), row: obj(entry['value'], `profile ${String(entry['name'])}'s row`) };
  });
  expect(listed.map((p) => p.name), 'the shipped importer profiles').toEqual(expect.arrayContaining(SHIPPED_IMPORTERS));
  for (const p of listed) expect(arr(p.row['sources'], `profile ${p.name}'s sources`).length, `profile ${p.name} names its sources`).toBeGreaterThan(0);
  return listed;
}
const writesGltf = (p: Profile): boolean => GLTF_FORMATS.includes(String(p.row['format']));
export const importerProfiles = (bin: string, evidence: string): Profile[] => shippedProfiles(bin, evidence).filter(writesGltf);
export function freeImports(profiles: Profile[]): string[] {
  return profiles.filter((p) => at(p.row, 'check', 'free') === true && at(p.row, 'check', 'decision') === false && p.name !== 'gltf').map((p) => p.name).sort();
}

export interface Written { profile: Profile; dir: string; path: string; file: Buffer; row: JsonObject }
export const gltfOf = (w: Written): Gltf => readGlb(w.file, `${w.profile.name}'s file`);
const fileName = (p: Profile): string => `asset.${writesGltf(p) ? 'glb' : String(p.row['format'])}`;
export interface Exported { receipt: JsonObject; outputs: Map<string, Written> }
export function exportFor(bin: string, evidence: string, document: JsonObject, profiles: Profile[], fields: JsonObject, extra: Record<string, JsonObject> = {}): Exported {
  const root = join(evidence, 'out');
  const outputs = Object.fromEntries(profiles.map((p) => [p.name, { profile: p.name, file: join(root, p.name, fileName(p)), ...(writesGltf(p) ? { format: 'glb' } : {}), ...extra[p.name] }]));
  const [reply] = exportReplies(bin, evidence, document, [{ out: join(root, 'plain.glb'), gltf: { ...fields, outputs } }]);
  const receipt = receiptOf(reply!, String(document['id']));
  const rows = obj(receipt['outputs'], 'receipt.outputs');
  return {
    receipt,
    outputs: new Map(profiles.map((p) => {
      const dir = join(root, p.name);
      const path = join(dir, fileName(p));
      expect(existsSync(path), `the export wrote ${p.name}'s file`).toBe(true);
      const file = readFileSync(path);
      const row = obj(rows[p.name], `receipt.outputs.${p.name}`);
      expect(row['file'], `receipt.outputs.${p.name}.file is the written file's SHA-256`).toBe(sha256(file));
      return [p.name, { profile: p, dir, path, file, row }];
    })),
  };
}

export const extensionsOf = (g: Gltf): string[] => {
  const json = g.json as unknown as JsonObject;
  const named = new Set<string>([...(json['extensionsUsed'] as string[] | undefined ?? []), ...(json['extensionsRequired'] as string[] | undefined ?? [])]);
  const walk = (v: JsonValue | undefined): void => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (isObject(v)) for (const [k, inner] of Object.entries(v)) { if (k === 'extensions' && isObject(inner)) Object.keys(inner).forEach((n) => named.add(n)); if (k !== 'extras') walk(inner); }
  };
  walk(json);
  return [...named].sort();
};
export const trianglesOf = (g: Gltf, mesh: number): number => g.json.meshes![mesh]!.primitives.reduce((sum, p) => sum + g.json.accessors![p.indices ?? p.attributes['POSITION']!]!.count / 3, 0);
export const meshNodes = (g: Gltf): { node: GNode; index: number }[] => (g.json.nodes ?? []).map((node, index) => ({ node, index })).filter(({ node }) => node.mesh !== undefined);
export function worldBox(g: Gltf): { min: number[]; max: number[] } {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const { node, index } of meshNodes(g)) for (const p of g.json.meshes![node.mesh!]!.primitives) {
    const a = g.json.accessors![p.attributes['POSITION']!]! as unknown as { min: number[]; max: number[] };
    for (let c = 0; c < 8; c++) transformPoint(worldMatrix(g, index), [0, 1, 2].map((k) => (c & (1 << k) ? a.max[k]! : a.min[k]!))).forEach((v, k) => { min[k] = Math.min(min[k]!, v); max[k] = Math.max(max[k]!, v); });
  }
  return { min, max };
}

const LEVEL = /lod[_\-. ]?(\d+)/gi;
export interface NamedMesh { path: string; triangles: number }
export function lodFailures(meshes: NamedMesh[], maxima: number[], where: string): string[] {
  const levels = new Map<number, number>();
  for (const m of meshes) {
    const level = [...m.path.matchAll(LEVEL)].at(-1)?.[1];
    if (level !== undefined) levels.set(Number(level), (levels.get(Number(level)) ?? 0) + m.triangles);
  }
  const found = maxima.map((_, k) => levels.get(k));
  if (levels.size !== maxima.length || found.some((n) => n === undefined)) return [`${where} finds the levels ${brief([...levels.keys()])}, not the chest's ${maxima.length} LODs, among ${brief(meshes as unknown as JsonValue)}`];
  const failures = found.flatMap((n, k) => (n! > 0 && n! <= maxima[k]! && (k === 0 || n! < found[k - 1]!) ? [] : [`${where}'s LOD${k} has ${n} triangles, where the chest's is at most ${maxima[k]} and under the level before`]));
  if (found[0] !== maxima[0]) failures.push(`${where}'s LOD0 has ${found[0]} triangles, not the chest's ${maxima[0]}`);
  return failures;
}
export function meshTriangles(w: Written): number[] {
  if (writesGltf(w.profile)) { const g = gltfOf(w); return (g.json.meshes ?? []).map((_, k) => trianglesOf(g, k)); }
  if (w.path.endsWith('.obj')) return w.file.toString('utf8').split(/^o .*$/m).map((part) => part.split('\n').filter((l) => l.startsWith('f ')).reduce((n, l) => n + l.trim().split(/\s+/).length - 3, 0)).filter((n) => n > 0);
  const ran = spawnSync('/usr/bin/usdcat', [w.path], { encoding: 'utf8', maxBuffer: 2 ** 30 });
  if (ran.status !== 0) blocked(`${w.profile.name}'s triangles are read with usdcat, which exits ${String(ran.status)}: ${(ran.stderr ?? String(ran.error)).slice(-500)}`);
  return [...ran.stdout.matchAll(/faceVertexCounts = \[([^\]]*)\]/g)].map((m) => m[1]!.split(',').reduce((n, c) => n + Number(c) - 2, 0));
}
export function mapBytes(w: Written, name: string): Buffer {
  const beside = join(w.dir, name);
  if (existsSync(beside)) return readFileSync(beside);
  const ran = spawnSync('/usr/bin/unzip', ['-p', w.path, name], { maxBuffer: 2 ** 28 });
  expect(ran.status, `${w.profile.name}'s map ${name} is beside its file or inside it`).toBe(0);
  return ran.stdout;
}
export const offBy = (a: number[], b: number[]): number => Math.max(...b.map((v, k) => Math.abs(v - (a[k] ?? Number.NaN))));
export const ERROR_LINE = /\bError\b|ERROR|Traceback/;
export const errorLines = (log: string): string[] => log.split('\n').filter((l) => ERROR_LINE.test(l));

export function imagesOf(g: Gltf, dir: string): { mime: string; bytes: Buffer }[] {
  const json = g.json as unknown as { images?: { bufferView?: number; uri?: string; mimeType?: string }[]; bufferViews?: { byteOffset?: number; byteLength: number }[] };
  return (json.images ?? []).map((im) => {
    const view = im.bufferView === undefined ? undefined : json.bufferViews![im.bufferView]!;
    const bytes = view ? g.bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength) : readFileSync(join(dir, String(im.uri)));
    return { mime: im.mimeType ?? '', bytes };
  });
}

export interface DataMap { at: (uv: number[]) => number }
const dataMap = (width: number, height: number, code: (texel: number) => number): DataMap => ({
  at: ([u, v]) => code(Math.min(height - 1, Math.floor(v! * height)) * width + Math.min(width - 1, Math.floor(u! * width))) / 255,
});
const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 4: 2, 6: 4 };
export async function firstChannel(bytes: Buffer, what: string): Promise<DataMap> {
  if (bytes.subarray(1, 7).toString('latin1') === 'KTX 20') {
    const image = await decodeLevel0(bytes);
    return dataMap(image.width, image.height, (k) => image.rgba[4 * k]!);
  }
  expect(bytes.subarray(1, 4).toString('latin1'), `${what} is a PNG or KTX2 image`).toBe('PNG');
  const [width, height, depth, color, interlace] = [bytes.readUInt32BE(16), bytes.readUInt32BE(20), bytes[24]!, bytes[25]!, bytes[28]!];
  expect([depth, interlace, CHANNELS[color] !== undefined], `${what} is an 8-bit PNG with whole channels`).toEqual([8, 0, true]);
  const data: Buffer[] = [];
  for (let p = 8; p < bytes.length; p += 12 + bytes.readUInt32BE(p)) if (bytes.toString('latin1', p + 4, p + 8) === 'IDAT') data.push(bytes.subarray(p + 8, p + 8 + bytes.readUInt32BE(p)));
  const raw = inflateSync(Buffer.concat(data));
  const n = CHANNELS[color]!;
  const stride = width * n;
  const out = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) for (let i = 0; i < stride; i++) {
    const left = i >= n ? out[y * stride + i - n]! : 0;
    const up = y ? out[(y - 1) * stride + i]! : 0;
    const corner = i >= n && y ? out[(y - 1) * stride + i - n]! : 0;
    const nearest = [left, up, corner].reduce((best, v) => (Math.abs(left + up - corner - v) < Math.abs(left + up - corner - best) ? v : best), left);
    out[y * stride + i] = raw[y * (stride + 1) + 1 + i]! + [0, left, up, (left + up) >> 1, nearest][raw[y * (stride + 1)]!]!;
  }
  return dataMap(width, height, (k) => out[k * n]!);
}

export function copyOutput(w: Written, to: string): void {
  mkdirSync(to, { recursive: true });
  cpSync(w.dir, to, { recursive: true });
}
export const readJson = (path: string): JsonObject => obj(JSON.parse(readFileSync(path, 'utf8')) as JsonValue, path);
export const writeJson = (path: string, value: JsonValue): string => { writeFileSync(path, `${JSON.stringify(value, null, 1)}\n`); return path; };
