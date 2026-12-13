import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { blocked } from '../423/helpers.ts';
import { readGlb } from '../434/export/helpers.ts';
import { accessorValues, type Gltf } from '../434/geometry/helpers.ts';
import { SAMPLES_REPO, brief, packGltf, upstreamFile, type JsonObject, type JsonValue } from '../434-oracle/helpers.ts';

for (const key of Object.keys(process.env)) if (/^GIT_/.test(key)) delete process.env[key];

export const AC3 = 'AC3 #434.140453bf';
export const ITEM = 'cube';

type Json = { [key: string]: any };

const CUBE_DIR = 'Models/MeshoptCubeTest/glTF-Meshopt';
const pin = (name: string, sha256: string, size: number) => ({ ...SAMPLES_REPO, path: `${CUBE_DIR}/${name}`, sha256, size });
export const CUBE = {
  gltf: pin('MeshoptCubeTest.gltf', 'b5947609f3d8aba58de3d43101df3b635ffaaab5849431f8518af6a98a040433', 68034),
  bin: pin('MeshoptCubeTest.bin', '6578c1d82c5cc2b228e9513e37f348ca89cdb24b5985aa0567efef8d3c014360', 10528),
  images: {
    'row0.png': pin('row0.png', 'a26715d56e91e83b19e336174494bd3e39cfc3a5f1b6f1166951a9ec38bf6baa', 1568),
    'row1.png': pin('row1.png', '8b005615419b1efb98d3cce2fd9529fc53bd34337a317aece8cd4a7558053ec4', 3268),
    'row2.png': pin('row2.png', 'b4e1d53d2a5492adc2d148b19b421733fb23edf1a0aded6fea1ec11c710f11b0', 3324),
    'row3.png': pin('row3.png', 'ae96accde34a0a35ffe63a2fa4f777eaeacf6d3157e6ef69ba5da285949d7f77', 3026),
    'row4.png': pin('row4.png', '689cf0ae16c22125a4a1ad44e0431aed1a92a101def096161d133ec56906bca3', 2884),
    'col0.png': pin('col0.png', '250410286de74c532ee877b51b039228742a2e4d7fd611dce29230e841ab75f7', 1511),
    'col1.png': pin('col1.png', '10a6db3432385dceaacb15a66f94ce79c6c2460d9b1ef1f25c3399bd2d0ee521', 1563),
    'col2.png': pin('col2.png', '28f15b21a88b213315e13cdcb7914007934e69f3ed8b8dc9495f469d865d57e7', 1458),
    'col3.png': pin('col3.png', 'd518c528b85d9c2c5915c5822b152ac8c162da1bc11a9581e5486d53ebaeb11a', 1586),
    'col4.png': pin('col4.png', '8f5659a0451392c567217b432a6c83f65a6c22eb3a225e853daa45ec847abdb3', 1062),
  },
};

const MESHOPT = { version: '1.3.0', integrity: 'sha512-2oZqMAcEEiCtXWUjIGtZ71oPx1B0ZxYGTqIKsXB1wzWFhleNsCFxQuUJzgCV706bRcwPWtMGf1odmQvAcqKkIw==' };
interface Decoder { ready: Promise<void>; decodeGltfBuffer: (target: Uint8Array, count: number, size: number, source: Uint8Array, mode: string, filter?: string) => void }
let decoder: Promise<Decoder> | undefined;
async function fetchDecoder(): Promise<Decoder> {
  const dir = join(homedir(), '.cache', 'deepbuild-acceptance', `meshoptimizer-${MESHOPT.version}`);
  const tgz = join(dir, 'meshoptimizer.tgz');
  const integrity = (b: Buffer): string => `sha512-${createHash('sha512').update(b).digest('base64')}`;
  const unblock = `run once with the network, or place npm's meshoptimizer-${MESHOPT.version}.tgz (${MESHOPT.integrity}) at ${tgz.replace(homedir(), '~')}`;
  if (!existsSync(tgz) || integrity(readFileSync(tgz)) !== MESHOPT.integrity) {
    let bytes: Buffer;
    try {
      const response = await fetch(`https://registry.npmjs.org/meshoptimizer/-/meshoptimizer-${MESHOPT.version}.tgz`);
      bytes = Buffer.from(await response.arrayBuffer());
    } catch (e) { return blocked(`meshoptimizer ${MESHOPT.version} couldn't be fetched from npm: ${e instanceof Error ? e.message : String(e)}`, unblock); }
    if (integrity(bytes) !== MESHOPT.integrity) return blocked(`the fetched meshoptimizer ${MESHOPT.version} isn't ${MESHOPT.integrity}`, unblock);
    mkdirSync(dir, { recursive: true });
    writeFileSync(`${tgz}.${process.pid}`, bytes);
    renameSync(`${tgz}.${process.pid}`, tgz);
  }
  const entry = join(dir, 'package', 'meshopt_decoder.mjs');
  if (!existsSync(entry)) {
    const tar = spawnSync('tar', ['-xzf', tgz, '-C', dir], { encoding: 'utf8' });
    if (tar.status !== 0) return blocked(`meshoptimizer's package didn't unpack: ${tar.stderr}`, unblock);
  }
  const { MeshoptDecoder } = (await import(pathToFileURL(entry).href)) as { MeshoptDecoder: Decoder };
  await MeshoptDecoder.ready;
  return MeshoptDecoder;
}
const meshoptDecoder = (): Promise<Decoder> => (decoder ??= fetchDecoder());

const COMPRESSION = ['EXT_meshopt_compression', 'KHR_meshopt_compression'];
const compressionOf = (view: Json): Json | undefined => COMPRESSION.map((k) => view['extensions']?.[k] as Json | undefined).find((e) => e !== undefined);
function decodedView(d: Decoder, buffer: Buffer, packed: Json, filtered: boolean): Buffer {
  const target = new Uint8Array(packed['count'] * packed['byteStride']);
  const at = packed['byteOffset'] ?? 0;
  d.decodeGltfBuffer(target, packed['count'], packed['byteStride'], new Uint8Array(buffer.subarray(at, at + packed['byteLength'])), packed['mode'], filtered ? (packed['filter'] ?? 'NONE') : 'NONE');
  return Buffer.from(target.buffer, target.byteOffset, target.byteLength);
}

export async function decodedSampleGlb(): Promise<Buffer> {
  const json = JSON.parse((await upstreamFile(CUBE.gltf)).toString('utf8')) as Json;
  const bin = await upstreamFile(CUBE.bin);
  const d = await meshoptDecoder();
  const parts: Buffer[] = [];
  let at = 0;
  for (const [i, view] of (json['bufferViews'] as Json[]).entries()) {
    const packed = view['extensions']?.['KHR_meshopt_compression'] as Json | undefined;
    if (!packed && view['buffer'] !== 0) throw Error(`MeshoptCubeTest's buffer view ${i} reads buffer ${view['buffer']} uncompressed, which the sample doesn't deliver`);
    if (packed && packed['buffer'] !== 0) throw Error(`MeshoptCubeTest's buffer view ${i} holds its compressed data in buffer ${packed['buffer']}, not MeshoptCubeTest.bin`);
    const bytes = packed ? decodedView(d, bin, packed, true) : bin.subarray(view['byteOffset'] ?? 0, (view['byteOffset'] ?? 0) + view['byteLength']);
    const pad = (4 - (at % 4)) % 4;
    parts.push(Buffer.alloc(pad), bytes);
    at += pad;
    view['buffer'] = 0;
    view['byteOffset'] = at;
    view['byteLength'] = bytes.length;
    delete view['extensions'];
    at += bytes.length;
  }
  json['buffers'] = [{ byteLength: at }];
  for (const key of ['extensionsUsed', 'extensionsRequired']) json[key] = (json[key] as string[]).filter((e) => e !== 'KHR_meshopt_compression');
  const images: Record<string, Buffer> = {};
  for (const [uri, p] of Object.entries(CUBE.images)) images[uri] = await upstreamFile(p);
  return packGltf(json as JsonObject, Buffer.concat(parts), images);
}

export interface Opened extends Gltf { bin: Buffer }
export async function openWithRawMeshoptWords(bytes: Buffer, what: string): Promise<Opened> {
  const g = readGlb(bytes, what);
  const json = g.json as Json;
  const views: Buffer[] = [];
  for (const [i, view] of ((json['bufferViews'] ?? []) as Json[]).entries()) {
    const packed = compressionOf(view);
    if (packed && packed['buffer'] !== 0) throw Error(`${what}: buffer view ${i} holds its compressed data in buffer ${packed['buffer']}, not the .glb's binary chunk`);
    views.push(packed ? decodedView(await meshoptDecoder(), g.bin, packed, false) : g.bin.subarray(view['byteOffset'] ?? 0, (view['byteOffset'] ?? 0) + view['byteLength']));
  }
  return { json, views, bin: g.bin };
}

export const UPSTREAM_DECODE_FILTER_EXP = { data: [0, 0xff000003, 0x02fffff7, 0xfe7fffff], expected: [0, 0x3fc00000, 0xc2100000, 0x49fffffe] };
export const UPSTREAM_ENCODE_FILTER_EXP = {
  data: [1, -23.4, -0.1, 11.0],
  encoded: [
    [0xf3002000, 0xf7ffd133, 0xefffcccd, 0xf6002c00],
    [0xf7000200, 0xf7ffd133, 0xf6ffff9a, 0xf6002c00],
    [0xf3002000, 0xf7ffd133, 0xf3fffccd, 0xf7001600],
    [0xf3002000, 0xf7ffd133, 0xf2fff99a, 0xf6002c00],
  ],
  within: 1e-3,
};
export const bitsOf = (x: number): number => new Uint32Array(new Float32Array([x]).buffer)[0]!;
export const expDecoded = (word: number): number => Math.fround(((word << 8) >> 8) * 2 ** (word >> 24));
export const expStep = (word: number): number => 2 ** (word >> 24);

export function portedExpRuleFailures(): string[] {
  const failures: string[] = [];
  const bits = UPSTREAM_DECODE_FILTER_EXP.data.map((w) => bitsOf(expDecoded(w)));
  if (bits.join() !== UPSTREAM_DECODE_FILTER_EXP.expected.join()) failures.push(`the ported exponent rule gives ${bits.map((b) => b.toString(16))}, not decodeFilterExp's ${UPSTREAM_DECODE_FILTER_EXP.expected.map((b) => b.toString(16))}`);
  for (const words of UPSTREAM_ENCODE_FILTER_EXP.encoded) words.forEach((w, i) => {
    const off = Math.abs(expDecoded(w) - Math.fround(UPSTREAM_ENCODE_FILTER_EXP.data[i]!));
    if (!(off < UPSTREAM_ENCODE_FILTER_EXP.within) || off > expStep(w)) failures.push(`upstream's encoded word ${w.toString(16)} decodes ${off} from ${UPSTREAM_ENCODE_FILTER_EXP.data[i]}, past ${UPSTREAM_ENCODE_FILTER_EXP.within} or its step ${expStep(w)}`);
  });
  return failures;
}

export interface Corner { at: number[]; allowed: number[] }
export type Triangle = [Corner, Corner, Corner];

export function trianglesOf(g: Gltf, primitive: Json, cornerAt: (vertex: number) => Corner): Triangle[] {
  const count = g.json['accessors'][primitive['attributes']['POSITION']]['count'] as number;
  const order = typeof primitive['indices'] === 'number' ? accessorValues(g, primitive['indices']) : Array.from({ length: count }, (_, i) => i);
  const out: Triangle[] = [];
  for (let k = 0; k + 2 < order.length; k += 3) out.push([cornerAt(order[k]!), cornerAt(order[k + 1]!), cornerAt(order[k + 2]!)]);
  return out;
}

export function f32Corners(g: Gltf, primitive: Json): Triangle[] {
  const positions = accessorValues(g, primitive['attributes']['POSITION']);
  return trianglesOf(g, primitive, (v) => {
    const at = positions.slice(v * 3, v * 3 + 3);
    return { at, allowed: at.map((x) => 2.4e-7 * Math.max(1, Math.abs(x))) };
  });
}

export function exponentWordCorners(g: Gltf, primitive: Json, step: number): Triangle[] {
  const a = g.json['accessors'][primitive['attributes']['POSITION']] as Json;
  const view = g.views[a['bufferView']]!;
  const stride = g.json['bufferViews'][a['bufferView']]['byteStride'] ?? 12;
  return trianglesOf(g, primitive, (v) => {
    const words = [0, 1, 2].map((c) => view.readUInt32LE((a['byteOffset'] ?? 0) + v * stride + c * 4));
    return { at: words.map(expDecoded), allowed: words.map((w) => Math.min(expStep(w), step)) };
  });
}

function rotationOff(t: Triangle, u: Triangle, r: number): number {
  let worst = -Infinity;
  for (let j = 0; j < 3; j++) for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(t[j]!.at[c]! - u[(j + r) % 3]!.at[c]!) - t[j]!.allowed[c]!);
  return worst;
}
export function unmatchedTriangles(got: Triangle[], want: Triangle[]): string[] {
  if (got.length !== want.length) return [`${got.length} triangles, ${want.length} wanted`];
  const used = new Set<number>();
  const misses: string[] = [];
  got.forEach((t, k) => {
    let best = { u: -1, over: Infinity };
    want.forEach((u, i) => {
      if (used.has(i)) return;
      for (let r = 0; r < 3; r++) { const over = rotationOff(t, u, r); if (over < best.over) best = { u: i, over }; }
    });
    if (best.over < 0) used.add(best.u);
    else misses.push(`triangle ${k} [${t.map((c) => c.at.join(', ')).join(' | ')}] reaches ${best.over} beyond a whole allowance (a step, or f32 rounding) from the nearest wanted triangle, under any rotation of its corners`);
  });
  return misses;
}

const primitivesOf = (json: Json): { mesh: number; primitive: number; p: Json }[] =>
  ((json['meshes'] ?? []) as Json[]).flatMap((m, mesh) => (m['primitives'] as Json[]).map((p, primitive) => ({ mesh, primitive, p })));

export async function sampleGeometryMissing(sample: Buffer, plain: Buffer): Promise<string[]> {
  const s = await openWithRawMeshoptWords(sample, 'the decoded MeshoptCubeTest');
  const o = await openWithRawMeshoptWords(plain, 'the uncompressed export');
  const exported = primitivesOf(o.json).map(({ p }) => f32Corners(o, p));
  return primitivesOf(s.json).flatMap(({ mesh, p }) => {
    const want = f32Corners(s, p);
    return exported.some((got) => unmatchedTriangles(want, got).length === 0) ? [] : [`MeshoptCubeTest's mesh ${mesh} (${String(s.json['meshes'][mesh]['name'])}) has no primitive in the uncompressed export with its ${want.length} triangles`];
  });
}

export async function meshoptOutputFailures(plainBytes: Buffer, packedBytes: Buffer, steps: JsonObject): Promise<string[]> {
  const failures: string[] = [];
  const plain = await openWithRawMeshoptWords(plainBytes, 'the uncompressed export');
  const packed = await openWithRawMeshoptWords(packedBytes, 'the meshopt output');
  if (!((packed.json['extensionsRequired'] ?? []) as string[]).includes('EXT_meshopt_compression')) failures.push(`the meshopt output's extensionsRequired is ${brief(packed.json['extensionsRequired'])}, without EXT_meshopt_compression`);
  const a = primitivesOf(plain.json);
  const b = primitivesOf(packed.json);
  if (a.length === 0) failures.push('the uncompressed export holds no primitive');
  if (a.map((x) => `${x.mesh}/${x.primitive}`).join() !== b.map((x) => `${x.mesh}/${x.primitive}`).join()) return [...failures, `the meshopt output's meshes and primitives ${b.map((x) => `${x.mesh}/${x.primitive}`).join(' ')} aren't the uncompressed export's ${a.map((x) => `${x.mesh}/${x.primitive}`).join(' ')}`];
  for (const [k, { mesh, primitive, p }] of b.entries()) {
    const where = `mesh ${mesh} primitive ${primitive}`;
    const view = packed.json['accessors'][p['attributes']['POSITION']]['bufferView'];
    const ext = packed.json['bufferViews'][view]?.['extensions']?.['EXT_meshopt_compression'] as Json | undefined;
    if (ext?.['filter'] !== 'EXPONENTIAL') { failures.push(`${where}: POSITION's buffer view ${view} isn't EXT_meshopt_compression with the EXPONENTIAL filter: ${brief(packed.json['bufferViews'][view])}`); continue; }
    const step = steps[String(mesh)];
    if (typeof step !== 'number' || !(step > 0)) { failures.push(`${where}: outputs.packed.steps gives ${brief(step as JsonValue)} for mesh ${mesh}, not a step`); continue; }
    failures.push(...unmatchedTriangles(exponentWordCorners(packed, p, step), f32Corners(plain, a[k]!.p)).map((m) => `${where}, decoded: ${m}`));
  }
  return failures;
}
