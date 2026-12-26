import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { expect } from 'vitest';
import { brief, isObject, putEvidence, run, sha256, type JsonObject, type JsonValue } from '../../1938/helpers.ts';
import { decodePng, firstDifference } from '../../1986/images.ts';
import { glb } from '../../434-oracle/helpers.ts';
import { CAMERA, accessorValues, houseDoc, localMatrix, markBox, multiply, readGlb, sceneOf, transformPoint, type Gltf, type M4 } from '../../434/export/helpers.ts';

for (const key of Object.keys(process.env)) if (/^GIT_/.test(key)) delete process.env[key];

export const AC = {
  17: 'AC17 #436.3453caac',
  18: 'AC18 #436.dba82f27',
  19: 'AC19 #436.cfa29719',
} as const;
export const TIMEOUT = 3_600_000;
export type Planted = 'print_in_metres' | 'draco_one_step_past';
export const THREE_MF_TOOL = '3mf-convert@1.0.0';
export const MESH_TOOL = 'mesh-import@5.3.0';
export const SUITE_LICENSE = { name: 'CC0-1.0, written by the #436 print acceptance suite', allows: ['export', 'report'] as ('export' | 'report')[] };

type Json = { [key: string]: any };

const DOC = '01JB0436P00000000000000001';
const YOU = { pid: 3002, start: 3_000 };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 },
];

export interface ProfileOutput { profile: string; file: string; format?: string; compress?: string }
export interface ExportCall { out: string; outputs: Record<string, ProfileOutput> }
export function exportReplies(bin: string, evidence: string, document: JsonObject, calls: ExportCall[], planted?: Planted): JsonObject[] {
  const replies = run(bin, {
    evidence, sessions: {}, processes: PROCESSES, panels: { main: { rect: [0, 0, 1920, 1080] } }, docs: { [DOC]: { panel: 'main' } }, ...(planted ? { planted } : {}),
    calls: [
      { call: 'deep show', peer: YOU, doc: DOC, document, include: ['issues'] },
      ...calls.map((c): JsonObject => ({
        call: 'export', doc: DOC, out: c.out, video: { codec: 'gltf' }, range: { still: { t: 0 } },
        gltf: { keep: { ids: 'extras' }, outputs: c.outputs as unknown as JsonObject },
      })),
    ],
  });
  expect(replies[0]!['outcome'], `${String(document['id'])} is presented for its export: ${brief(replies[0])}`).toBe('presented');
  return replies.slice(1);
}
export function receiptOf(reply: JsonObject, what: string): JsonObject {
  expect(reply['outcome'], `${what} is exported: ${brief(reply, 3000)}`).toBe('exported');
  expect(isObject(reply['receipt']), `${what}: the reply holds a receipt`).toBe(true);
  return reply['receipt'] as JsonObject;
}
export function outputRow(receipt: JsonObject, name: string): JsonObject {
  const outputs = receipt['outputs'];
  const row = isObject(outputs) ? outputs[name] : undefined;
  expect(isObject(row), `receipt.outputs.${name} is a row: ${brief(outputs)}`).toBe(true);
  return row as JsonObject;
}
export function writtenOutput(receipt: JsonObject, name: string, path: string): Buffer {
  expect(existsSync(path), `the export wrote output ${name} at its file`).toBe(true);
  const bytes = readFileSync(path);
  expect(outputRow(receipt, name)['file'], `receipt.outputs.${name}.file is the written file's SHA-256`).toBe(sha256(bytes));
  return bytes;
}

export const CUBE_MM = 20;
export function calibrationCubeDoc(): JsonObject {
  return sceneOf('calibration-cube-436', { cam: CAMERA, cube: markBox([0.02, 0.02, 0.02], [0, 0.01, 0]) });
}

export const OPEN_EDGES = 3;
export function openBoxGlb(): Buffer {
  const corners = Array.from({ length: 8 }, (_, i) => [i & 1, (i >> 1) & 1, (i >> 2) & 1].map((b) => b * 0.02));
  const faces = [[0, 2, 3], [0, 3, 1], [4, 5, 7], [4, 7, 6], [0, 1, 5], [0, 5, 4], [2, 6, 7], [2, 7, 3], [0, 4, 6], [0, 6, 2], [1, 3, 7], [1, 7, 5]];
  const kept = faces.slice(1).flat();
  const positions = Buffer.from(new Float32Array(corners.flat()).buffer);
  const indices = Buffer.from(new Uint16Array(kept).buffer);
  const bin = Buffer.concat([positions, indices]);
  return glb({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'open', mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 8, type: 'VEC3', min: [0, 0, 0], max: [0.02, 0.02, 0.02] },
      { bufferView: 1, componentType: 5123, count: kept.length, type: 'SCALAR' },
    ],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: positions.length }, { buffer: 0, byteOffset: positions.length, byteLength: indices.length }],
    buffers: [{ byteLength: bin.length }],
  }, bin);
}
export function openPartDoc(evidence: string): JsonObject {
  const sha = putEvidence(evidence, openBoxGlb());
  return sceneOf('open-part-436', {
    cam: CAMERA,
    part: { kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, at: { pos: [0, 0, 0] } },
  }, { assets: { part: { sha256: sha, kind: 'mesh', license: { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'An open box written by the #436 print acceptance suite' } } } });
}

export { houseDoc };

export function namesValue(v: JsonValue | undefined, key: string, value: JsonValue): boolean {
  if (Array.isArray(v)) return v.some((x) => namesValue(x, key, value));
  if (isObject(v)) return v[key] === value || Object.values(v).some((x) => namesValue(x, key, value));
  return false;
}

export interface Solid { extents: number[]; volume: number; triangles: number }
export function solidOf(triangles: number[][][]): Solid {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  let six = 0;
  for (const [a, b, c] of triangles) {
    for (const p of [a!, b!, c!]) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k]!, p[k]!); hi[k] = Math.max(hi[k]!, p[k]!); }
    six += a![0]! * (b![1]! * c![2]! - b![2]! * c![1]!) - a![1]! * (b![0]! * c![2]! - b![2]! * c![0]!) + a![2]! * (b![0]! * c![1]! - b![1]! * c![0]!);
  }
  return { extents: [0, 1, 2].map((k) => hi[k]! - lo[k]!), volume: six / 6, triangles: triangles.length };
}
export function cubeFailures(s: Solid, what: string): string[] {
  const failures: string[] = [];
  s.extents.forEach((e, k) => { if (!(Math.abs(e - CUBE_MM) <= 0.001)) failures.push(`${what} reads ${e} mm along ${'xyz'[k]}, not 20.000 mm within 0.001 mm`); });
  if (!(Math.abs(s.volume - 8000) <= 8000 * 1e-6)) failures.push(`${what} reads a volume of ${s.volume} mm³, not 8,000 mm³ within 1e-6 relative`);
  return failures;
}

export function binaryStlTriangles(bytes: Buffer, what: string): number[][][] {
  expect(bytes.length >= 84, `${what} holds a binary STL header and count`).toBe(true);
  const count = bytes.readUInt32LE(80);
  expect(bytes.length, `${what} is a binary STL: 84 bytes and 50 a triangle for its ${count} triangles`).toBe(84 + 50 * count);
  return Array.from({ length: count }, (_, i) => [0, 1, 2].map((v) => [0, 1, 2].map((k) => bytes.readFloatLE(84 + 50 * i + 12 + 12 * v + 4 * k))));
}

function zipEntries(bytes: Buffer): Map<string, Buffer> {
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) if (bytes.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  if (end < 0) throw Error('it isn\'t a zip package');
  const files = new Map<string, Buffer>();
  for (let n = 0, at = bytes.readUInt32LE(end + 16); n < bytes.readUInt16LE(end + 10); n++) {
    const method = bytes.readUInt16LE(at + 10);
    const size = bytes.readUInt32LE(at + 20);
    const nameLength = bytes.readUInt16LE(at + 28);
    const offset = bytes.readUInt32LE(at + 42);
    const name = bytes.toString('utf8', at + 46, at + 46 + nameLength);
    at += 46 + nameLength + bytes.readUInt16LE(at + 30) + bytes.readUInt16LE(at + 32);
    const start = offset + 30 + bytes.readUInt16LE(offset + 26) + bytes.readUInt16LE(offset + 28);
    const packed = bytes.subarray(start, start + size);
    files.set(name.replace(/^\/+/, ''), method === 8 ? inflateRawSync(packed) : Buffer.from(packed));
  }
  return files;
}
const attrsOf = (tag: string): Record<string, string> => Object.fromEntries([...tag.matchAll(/([\w:]+)\s*=\s*"([^"]*)"/g)].map((m) => [m[1]!, m[2]!]));
const transformOf = (t: string | undefined): number[] => {
  const v = (t ?? '1 0 0 0 1 0 0 0 1 0 0 0').trim().split(/\s+/).map(Number);
  return [v[0]!, v[1]!, v[2]!, 0, v[3]!, v[4]!, v[5]!, 0, v[6]!, v[7]!, v[8]!, 0, v[9]!, v[10]!, v[11]!, 1];
};
export interface ThreeMf { unit: string | undefined; triangles: number[][][] }
export function readThreeMf(bytes: Buffer): ThreeMf {
  const files = zipEntries(bytes);
  const rels = files.get('_rels/.rels')?.toString('utf8') ?? '';
  const rel = [...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => attrsOf(m[0])).find((r) => /\/3dmodel$/.test(r['Type'] ?? ''));
  const model = files.get((rel?.['Target'] ?? '').replace(/^\/+/, ''))?.toString('utf8');
  if (!model) throw Error(`its _rels/.rels names no 3D model part it holds (${rel?.['Target'] ?? 'none'})`);
  const unit = attrsOf(/<model\b[^>]*>/.exec(model)?.[0] ?? '')['unit'];
  const objects = new Map<string, string>();
  for (const m of model.matchAll(/<object\b[^>]*>[\s\S]*?<\/object>/g)) objects.set(attrsOf(/<object\b[^>]*>/.exec(m[0])![0])['id']!, m[0]);
  const triangles: number[][][] = [];
  const place = (id: string, world: M4, depth: number): void => {
    const body = objects.get(id);
    if (!body || depth > 16) return;
    const vertices = [...body.matchAll(/<vertex\b[^>]*>/g)].map((v) => { const a = attrsOf(v[0]); return transformPoint(world, [Number(a['x']), Number(a['y']), Number(a['z'])]); });
    for (const t of body.matchAll(/<triangle\b[^>]*>/g)) { const a = attrsOf(t[0]); triangles.push([a['v1'], a['v2'], a['v3']].map((i) => vertices[Number(i)]!)); }
    for (const c of body.matchAll(/<component\b[^>]*>/g)) { const a = attrsOf(c[0]); place(a['objectid']!, multiply(world, transformOf(a['transform'])), depth + 1); }
  };
  const build = /<build\b[^>]*>([\s\S]*?)<\/build>/.exec(model)?.[1] ?? '';
  for (const item of build.matchAll(/<item\b[^>]*>/g)) { const a = attrsOf(item[0]); place(a['objectid']!, transformOf(a['transform']), 0); }
  return { unit, triangles };
}

export function sceneMeshes(g: Gltf): { node: number; world: M4 }[] {
  const json = g.json as Json;
  const out: { node: number; world: M4 }[] = [];
  const walk = (i: number, parent: M4): void => {
    const world = multiply(parent, localMatrix(json.nodes[i]));
    if (json.nodes[i].mesh !== undefined) out.push({ node: i, world });
    for (const c of json.nodes[i].children ?? []) walk(c, world);
  };
  const roots: number[] = json.scenes?.[json.scene ?? 0]?.nodes ?? (json.nodes ?? []).map((_: Json, i: number) => i);
  for (const r of roots) walk(r, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  return out;
}
export function worldTriangles(g: Gltf): number[][][] {
  const json = g.json as Json;
  const out: number[][][] = [];
  for (const { node, world } of sceneMeshes(g)) for (const p of json.meshes[json.nodes[node].mesh].primitives) {
    if ((p.mode ?? 4) !== 4) continue;
    const pos = accessorValues(g, p.attributes.POSITION);
    const idx = p.indices === undefined ? Array.from({ length: pos.length / 3 }, (_, i) => i) : accessorValues(g, p.indices);
    for (let t = 0; t + 2 < idx.length; t += 3) out.push([0, 1, 2].map((k) => transformPoint(world, pos.slice(idx[t + k]! * 3, idx[t + k]! * 3 + 3))));
  }
  return out;
}

const encodeSrgb = (c: number): number => Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055));
function normalMatrix(m: M4): number[][] {
  const a = [[m[0]!, m[4]!, m[8]!], [m[1]!, m[5]!, m[9]!], [m[2]!, m[6]!, m[10]!]];
  const cof = (r: number, c: number): number => {
    const rows = [0, 1, 2].filter((x) => x !== r);
    const cols = [0, 1, 2].filter((x) => x !== c);
    return (a[rows[0]!]![cols[0]!]! * a[rows[1]!]![cols[1]!]! - a[rows[0]!]![cols[1]!]! * a[rows[1]!]![cols[0]!]!) * ((r + c) % 2 ? -1 : 1);
  };
  const sign = Math.sign(a[0]![0]! * cof(0, 0) + a[0]![1]! * cof(0, 1) + a[0]![2]! * cof(0, 2)) || 1;
  return [0, 1, 2].map((r) => [0, 1, 2].map((c) => sign * cof(r, c)));
}
interface Corner { p: number[]; n: number[] | null; uv: number[] | null; c: number[] }
export function cornerTriangles(g: Gltf): Corner[][] {
  const json = g.json as Json;
  const triangles: Corner[][] = [];
  for (const { node, world } of sceneMeshes(g)) {
    const nm = normalMatrix(world);
    for (const p of json.meshes[json.nodes[node].mesh].primitives) {
      if ((p.mode ?? 4) !== 4) continue;
      const pos = accessorValues(g, p.attributes.POSITION);
      const nrm = p.attributes.NORMAL === undefined ? null : accessorValues(g, p.attributes.NORMAL);
      const uv = p.attributes.TEXCOORD_0 === undefined ? null : accessorValues(g, p.attributes.TEXCOORD_0);
      const width = p.attributes.COLOR_0 === undefined ? 0 : json.accessors[p.attributes.COLOR_0].type === 'VEC3' ? 3 : 4;
      const col = width ? accessorValues(g, p.attributes.COLOR_0) : null;
      const factor: number[] = json.materials?.[p.material]?.pbrMetallicRoughness?.baseColorFactor ?? [1, 1, 1, 1];
      const corner = (i: number): Corner => {
        const n = nrm && [0, 1, 2].map((r) => nm[r]![0]! * nrm[i * 3]! + nm[r]![1]! * nrm[i * 3 + 1]! + nm[r]![2]! * nrm[i * 3 + 2]!);
        const len = n ? Math.hypot(n[0]!, n[1]!, n[2]!) : 1;
        const own = col ? [col[i * width]!, col[i * width + 1]!, col[i * width + 2]!, width === 4 ? col[i * width + 3]! : 1] : [1, 1, 1, 1];
        const rgba = own.map((v, k) => v * factor[k]!);
        return {
          p: transformPoint(world, pos.slice(i * 3, i * 3 + 3)).map(Math.fround),
          n: n && n.map((v) => Math.fround(v / len)),
          uv: uv && [Math.fround(uv[i * 2]!), Math.fround(uv[i * 2 + 1]!)],
          c: [...rgba.slice(0, 3).map(encodeSrgb), Math.round(255 * rgba[3]!)],
        };
      };
      const idx = p.indices === undefined ? Array.from({ length: pos.length / 3 }, (_, i) => i) : accessorValues(g, p.indices);
      for (let t = 0; t + 2 < idx.length; t += 3) triangles.push([corner(idx[t]!), corner(idx[t + 1]!), corner(idx[t + 2]!)]);
    }
  }
  return triangles;
}
const cornerKey = (c: Corner): number[] => [...c.p, ...(c.n ?? []), ...(c.uv ?? []), ...c.c];
function before(a: number[], b: number[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i]! - b[i]!;
  return a.length - b.length;
}
export interface AttributeHashes { position: string; normal: string; uv0: string; color: string; triangles: number }
export function attributeHashes(g: Gltf): AttributeHashes {
  const canonical = cornerTriangles(g).map((t) => {
    const first = [0, 1, 2].reduce((best, k) => (before(cornerKey(t[k]!), cornerKey(t[best]!)) < 0 ? k : best), 0);
    return [t[first]!, t[(first + 1) % 3]!, t[(first + 2) % 3]!];
  }).sort((a, b) => before(a.flatMap(cornerKey), b.flatMap(cornerKey)));
  const corners = canonical.flat();
  const f32 = (values: (number[] | null)[]): string => (values.some((v) => v === null) ? 'missing' : createHash('sha256').update(Buffer.from(new Float32Array(values.flat() as number[]).buffer)).digest('hex'));
  return {
    position: f32(corners.map((c) => c.p)),
    normal: f32(corners.map((c) => c.n)),
    uv0: f32(corners.map((c) => c.uv)),
    color: createHash('sha256').update(Buffer.from(corners.flatMap((c) => c.c))).digest('hex'),
    triangles: canonical.length,
  };
}

export function baseColorImages(g: Gltf): Buffer[] {
  const json = g.json as Json;
  const out: Buffer[] = [];
  for (const m of json.materials ?? []) {
    const texture = m.pbrMetallicRoughness?.baseColorTexture;
    const image = texture && json.images?.[json.textures?.[texture.index]?.source];
    if (typeof image?.bufferView !== 'number') continue;
    const view = json.bufferViews[image.bufferView];
    out.push(g.bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength));
  }
  return out;
}
export const samePixels = (a: Buffer, b: Buffer): boolean => firstDifference(decodePng(a), decodePng(b)) === undefined;

export function plyHeader(bytes: Buffer): string {
  const end = bytes.indexOf('end_header\n');
  return end < 0 ? '' : bytes.toString('latin1', 0, end + 'end_header\n'.length);
}

export function quantizationFailures(plainBytes: Buffer, decodedBytes: Buffer, packedJson: Json): string[] {
  const failures: string[] = [];
  const source = readGlb(plainBytes, 'the uncompressed export');
  const decoded = readGlb(decodedBytes, 'the decoded draco output');
  const sj = source.json as Json;
  const dj = decoded.json as Json;
  if (!(packedJson.extensionsRequired ?? []).includes('KHR_draco_mesh_compression')) failures.push(`the draco output doesn't require KHR_draco_mesh_compression: ${JSON.stringify(packedJson.extensionsRequired ?? [])}`);
  if ((dj.meshes ?? []).length !== (sj.meshes ?? []).length) failures.push(`the draco output holds ${(dj.meshes ?? []).length} meshes, the uncompressed export ${(sj.meshes ?? []).length}`);
  (sj.meshes ?? []).forEach((mesh: Json, m: number) => {
    const all = mesh.primitives.flatMap((p: Json) => accessorValues(source, p.attributes.POSITION));
    const range = Math.max(...[0, 1, 2].map((k) => Math.max(...all.filter((_: number, i: number) => i % 3 === k)) - Math.min(...all.filter((_: number, i: number) => i % 3 === k))));
    const step = range / (2 ** 14 - 1);
    mesh.primitives.forEach((p: Json, k: number) => {
      const packed = packedJson.meshes?.[m]?.primitives?.[k];
      if (!packed?.extensions?.KHR_draco_mesh_compression) failures.push(`mesh ${m} primitive ${k} isn't draco-compressed in the output`);
      const q = dj.meshes?.[m]?.primitives?.[k];
      if (!q) { failures.push(`mesh ${m} primitive ${k} is missing from the decoded output`); return; }
      const a = accessorValues(source, p.attributes.POSITION);
      const b = accessorValues(decoded, q.attributes.POSITION);
      const triangles = (x: Gltf, prim: Json, n: number): number => (prim.indices === undefined ? n / 3 : (x.json as Json).accessors[prim.indices].count) / 3;
      if (triangles(source, p, a.length) !== triangles(decoded, q, b.length)) failures.push(`mesh ${m} primitive ${k} decodes ${triangles(decoded, q, b.length)} triangles, not the uncompressed ${triangles(source, p, a.length)}`);
      const far = (from: number[], to: number[]): number => {
        let worst = 0;
        for (let i = 0; i < from.length; i += 3) {
          let best = Infinity;
          for (let j = 0; j < to.length && best > 0; j += 3) best = Math.min(best, Math.max(Math.abs(from[i]! - to[j]!), Math.abs(from[i + 1]! - to[j + 1]!), Math.abs(from[i + 2]! - to[j + 2]!)));
          worst = Math.max(worst, best);
        }
        return worst;
      };
      const out = far(b, a);
      const missed = far(a, b);
      if (out > step) failures.push(`mesh ${m} primitive ${k}: a decoded position lies ${out} m from every uncompressed one, past the 14-bit step ${step} m over the mesh's bounds`);
      if (missed > step) failures.push(`mesh ${m} primitive ${k}: an uncompressed position lies ${missed} m from every decoded one, past the 14-bit step ${step} m over the mesh's bounds`);
    });
  });
  return failures;
}

export { brief, isObject, readGlb, sha256, type JsonObject, type JsonValue };
