import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { none, useBuild, useFolders } from '../1938/helpers.ts';
import { readGlb } from '../434/export/helpers.ts';
import { accessorValues, openGlb, type Gltf } from '../434/geometry/helpers.ts';
import {
  AC, SAMPLES_REPO, TIMEOUT, VALIDATOR_TOOL, assetsDoc, brief, exportOnce, exportedFile, isObject, packGltf, receiptOf, rejection, sha256, upstreamFile,
  type Exported, type JsonObject, type Planted,
} from './helpers.ts';

const show = useBuild();
const folder = useFolders();

const CUBE_DIR = 'Models/MeshoptCubeTest/glTF-Meshopt';
const pin = (name: string, sha: string, size: number) => ({ ...SAMPLES_REPO, path: `${CUBE_DIR}/${name}`, sha256: sha, size });
const CUBE = {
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
const UPSTREAM_EXP = { data: [0, 0xff000003, 0x02fffff7, 0xfe7fffff], expected: [0, 0x3fc00000, 0xc2100000, 0x49fffffe] };
const DECODER = join(homedir(), '.cache', 'deepbuild-acceptance', 'meshoptimizer-1.3.0', 'package', 'meshopt_decoder.mjs');

type Json = { [key: string]: any };
const bitsOf = (x: number): number => new Uint32Array(new Float32Array([x]).buffer)[0]!;
const expDecoded = (v: number): number => Math.fround(((v << 8) >> 8) * 2 ** (v >> 24));

async function cubeGlb(): Promise<Buffer> {
  const images: Record<string, Buffer> = {};
  for (const [uri, p] of Object.entries(CUBE.images)) images[uri] = await upstreamFile(p);
  return packGltf(JSON.parse((await upstreamFile(CUBE.gltf)).toString('utf8')) as JsonObject, await upstreamFile(CUBE.bin), images);
}
async function exportCube(planted?: Planted): Promise<Exported> {
  const evidence = folder();
  const document = assetsDoc('meshopt-434', [{ item: 'cube', bytes: await cubeGlb() }], {}, evidence);
  return exportOnce(show(), evidence, document, { outputs: { packed: { file: join(evidence, 'packed.glb'), compress: 'meshopt' } } }, planted);
}

const corners = (g: Gltf, p: Json): number[] => {
  const pos = accessorValues(g, p['attributes']['POSITION']);
  const order = typeof p['indices'] === 'number' ? accessorValues(g, p['indices']) : Array.from({ length: pos.length / 3 }, (_, i) => i);
  return order.flatMap((i) => pos.slice(i * 3, i * 3 + 3));
};
async function upstreamCodecFailures(plainBytes: Buffer, packedBytes: Buffer, steps: JsonObject): Promise<string[]> {
  const failures: string[] = [];
  const plain = await openGlb(plainBytes);
  const packed = await openGlb(packedBytes);
  const raw = readGlb(packedBytes, 'the meshopt output');
  const decoder = existsSync(DECODER) ? ((await import(pathToFileURL(DECODER).href)) as { MeshoptDecoder: { ready: Promise<void>; decodeGltfBuffer: (t: Uint8Array, c: number, s: number, src: Uint8Array, mode: string, filter?: string) => void } }).MeshoptDecoder : undefined;
  await decoder?.ready;
  const meshes = (packed.json['meshes'] ?? []) as Json[];
  if (meshes.length === 0) failures.push('the meshopt output holds no mesh');
  meshes.forEach((mesh, m) => (mesh['primitives'] as Json[]).forEach((p, k) => {
    const where = `mesh ${m} primitive ${k}`;
    const view = packed.json['accessors'][p['attributes']['POSITION']]['bufferView'];
    const ext = packed.json['bufferViews'][view]?.['extensions']?.['EXT_meshopt_compression'] as Json | undefined;
    if (!ext || ext['filter'] !== 'EXPONENTIAL') { failures.push(`${where}: POSITION's buffer view ${view} isn't EXT_meshopt_compression with the EXPONENTIAL filter: ${brief(packed.json['bufferViews'][view])}`); return; }
    if (!decoder) { failures.push(`the pinned meshoptimizer decoder isn't at ${DECODER.replace(homedir(), '~')}`); return; }
    const target = new Uint8Array(ext['count'] * ext['byteStride']);
    decoder.decodeGltfBuffer(target, ext['count'], ext['byteStride'], new Uint8Array(raw.bin.subarray(ext['byteOffset'] ?? 0, (ext['byteOffset'] ?? 0) + ext['byteLength'])), ext['mode'], 'NONE');
    const words = new Uint32Array(target.buffer, target.byteOffset, target.byteLength / 4);
    const filtered = packed.views[view]!;
    const off = Array.from(words).findIndex((w, i) => bitsOf(expDecoded(w)) !== filtered.readUInt32LE(i * 4));
    if (off >= 0) failures.push(`${where}: POSITION word ${off} decodes by upstream's exponent rule to ${bitsOf(expDecoded(words[off]!)).toString(16)}, the decoder's filter to ${filtered.readUInt32LE(off * 4).toString(16)}`);
    const step = steps[String(m)];
    if (typeof step !== 'number') { failures.push(`${where}: outputs.packed.steps gives no step for mesh ${m}`); return; }
    const a = corners(plain, plain.json['meshes'][m]['primitives'][k]);
    const b = corners(packed, p);
    if (a.length !== b.length) { failures.push(`${where}: ${b.length / 3} triangle corners in the meshopt output, ${a.length / 3} in the uncompressed file`); return; }
    const worst = a.reduce((most, v, i) => Math.max(most, Math.abs(v - b[i]!)), 0);
    if (worst > step) failures.push(`${where}: a decoded position moves ${worst} from the uncompressed file's, past its step ${step}`);
  }));
  return failures;
}

describe(`${AC[3]} meshoptimizer's codec tests and the MeshoptCubeTest sample, on our meshopt output`, () => {
  it(`${AC[3]} MeshoptCubeTest exported with a meshopt output is validated before compression, and its POSITION streams decode by upstream's exponent rule to within each mesh's step of the uncompressed file`, async () => {
    expect(UPSTREAM_EXP.data.map((v) => bitsOf(expDecoded(v))), 'the exponent rule as ported reproduces upstream decodeFilterExp\'s expected bit patterns').toEqual(UPSTREAM_EXP.expected);
    const e = await exportCube();
    const plain = exportedFile(e, 'MeshoptCubeTest');
    const receipt = receiptOf(e);
    const failures: string[] = [];
    const v = receipt['validator'];
    if (!isObject(v) || v['tool'] !== VALIDATOR_TOOL || v['errors'] !== 0 || v['file'] !== sha256(plain)) failures.push(`receipt.validator is ${brief(v)}, not ${VALIDATOR_TOOL} with 0 errors on the uncompressed file ${sha256(plain)}`);
    const out = isObject(receipt['outputs']) && isObject(receipt['outputs']['packed']) ? receipt['outputs']['packed'] : {};
    const packedPath = e.files[1]!;
    if (!existsSync(packedPath)) failures.push('the export wrote no meshopt output');
    else {
      const packed = readFileSync(packedPath);
      if (out['file'] !== sha256(packed)) failures.push(`receipt.outputs.packed.file is ${brief(out['file'])}, not the written output's ${sha256(packed)}`);
      failures.push(...(await upstreamCodecFailures(plain, packed, isObject(out['steps']) ? out['steps'] : {})));
    }
    none(failures, `${AC[3]}: MeshoptCubeTest's meshopt output`);
  }, TIMEOUT);

  it(`${AC[3]} a planted meshopt_one_step_off exporter is rejected on MeshoptCubeTest by the same codec assertion, naming the mesh`, async () => {
    const e = await exportCube('meshopt_one_step_off');
    const problems = await rejection(e, ['asset.roundtrip'], /"mesh"\s*:/, async (plain) => {
      const packedPath = e.files[1]!;
      if (!existsSync(packedPath)) return ['no meshopt output'];
      const out = receiptOf(e)['outputs'];
      const steps = isObject(out) && isObject(out['packed']) && isObject(out['packed']['steps']) ? out['packed']['steps'] : {};
      return upstreamCodecFailures(plain, readFileSync(packedPath), steps);
    });
    none(problems, `${AC[3]}: meshopt_one_step_off on MeshoptCubeTest`);
  }, TIMEOUT);
});
