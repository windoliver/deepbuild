import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sub, useBins, useDir } from '../../1729/helpers.ts';
import { ridgeGlb } from './fixtures.ts';
import {
  AC, SUN, TIMEOUT, accessorValues, camera, exportScene, failedIssues, meshNodesOf, obj, openGlb, receiptOf, sha256, validatedBeforeCompression,
  type Gltf, type Planted, type Scene,
} from './helpers.ts';

const bins = useBins();
const dir = useDir();

const ridge = (): Scene => ({ title: 'A ridge', items: { cam: camera([0, 2, 5], [0, 0, 0]), sun: SUN }, meshes: { ridge: ridgeGlb() } });
function exported(planted?: Planted) {
  const d = dir();
  const out = sub(d, 'out');
  return exportScene(bins.show(), sub(d, 'store'), out, ridge(), { outputs: { packed: { file: join(out, 'packed.glb'), compress: 'meshopt' } } }, planted);
}
function ridgeCorners(g: Gltf, what: string): { mesh: number; corners: number[] } {
  const nodes = meshNodesOf(g, 'ridge');
  expect(nodes.length, `${what} holds one mesh node named by the item ridge`).toBe(1);
  const p = g.json['meshes'][nodes[0]!.mesh]['primitives'][0];
  const positions = accessorValues(g, p['attributes']['POSITION']);
  const order = typeof p['indices'] === 'number' ? accessorValues(g, p['indices']) : Array.from({ length: positions.length / 3 }, (_, i) => i);
  return { mesh: nodes[0]!.mesh, corners: order.flatMap((i) => positions.slice(i * 3, i * 3 + 3)) };
}

describe(`${AC[3]} a meshopt output is held to the uncompressed file within its quantization step`, () => {
  it(`${AC[3]} the shipped exporter validates the file before compression and writes a meshopt output whose decoded positions sit within the receipt's step of it`, async () => {
    const e = exported();
    const receipt = receiptOf(e, 'the ridge');
    validatedBeforeCompression(e, receipt, 'the ridge');
    const packedBytes = readFileSync(e.files['packed']!);
    const o = obj(obj(receipt['outputs'], 'the ridge: receipt.outputs')['packed'], 'the ridge: receipt.outputs.packed');
    expect(o['file'], 'outputs.packed.file is the SHA-256 of the file written there').toBe(sha256(packedBytes));
    expect(o['compress'], 'outputs.packed is compressed with meshopt').toBe('meshopt');
    const packed = await openGlb(packedBytes);
    expect(packed.json['extensionsRequired'], 'the meshopt output requires EXT_meshopt_compression').toContain('EXT_meshopt_compression');
    const plain = ridgeCorners(await openGlb(readFileSync(e.out)), 'the uncompressed file');
    const decoded = ridgeCorners(packed, 'the meshopt output');
    const step = obj(o['steps'], 'outputs.packed.steps')[String(decoded.mesh)];
    expect(typeof step === 'number' && step > 0, `outputs.packed.steps names mesh ${decoded.mesh}'s quantization step, got ${JSON.stringify(step)}`).toBe(true);
    expect(decoded.corners.length, 'the meshopt output holds the uncompressed file\'s triangle corners').toBe(plain.corners.length);
    const worst = plain.corners.reduce((most, v, i) => Math.max(most, Math.abs(v - decoded.corners[i]!)), 0);
    expect(worst, `every decoded position is the uncompressed file's within the step ${String(step)}`).toBeLessThanOrEqual(step as number);
  }, TIMEOUT);

  it(`${AC[3]} a planted meshopt_one_step_off twin fails asset.roundtrip, naming the mesh, and writes no file`, () => {
    const issues = failedIssues(exported('meshopt_one_step_off'), 'asset.roundtrip', 'the ridge under meshopt_one_step_off');
    const naming = issues.filter((i) => i.code === 'roundtrip.quantization' && i.ids.includes('ridge') && i.raw['mesh'] !== undefined && i.raw['mesh'] !== null && /packed/.test(String(i.raw['output'])));
    expect(naming.length, `a roundtrip.quantization issue names ridge's mesh and the output packed: ${JSON.stringify(issues.map((i) => i.raw)).slice(0, 3000)}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
