import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { none, sub, useBins, useDir } from '../../1729/helpers.ts';
import { admittedMesh, probeOne } from '../../435/import/helpers.ts';
import { pairs } from './fixtures.ts';
import {
  AC, SUN, TIMEOUT, arr, camera, exportScene, failedIssues, geometryHash, isObject, meshNodesOf, obj, openGlb, primitiveOf, receiptOf, shapeOf,
  type Planted, type Primitive, type Scene,
} from './helpers.ts';

const bins = useBins();
const dir = useDir();

const meshes = (): Record<string, Buffer> => Object.fromEntries(pairs().flatMap((p) => [[`${p.name}-a`, p.a], [`${p.name}-b`, p.b]]));
const scene = (): Scene => ({ title: 'Five pairs', items: { cam: camera([4, 2, 8], [4, 0.5, 0]), sun: SUN }, meshes: meshes() });
function exported(planted?: Planted) {
  const d = dir();
  const out = sub(d, 'out');
  return exportScene(bins.show(), sub(d, 'store'), out, scene(), { outputs: { packed: { file: join(out, 'packed.glb'), compress: 'meshopt' } } }, planted);
}
const cornersOf = (p: Primitive, values: number[], width: number): number[] => p.indices.flatMap((i) => values.slice(i * width, i * width + width));
function streams(p: Primitive): Record<string, number[]> {
  const width = (values: number[]): number => values.length / (p.attributes['POSITION']!.length / 3);
  const out: Record<string, number[]> = {};
  for (const [name, v] of Object.entries(p.attributes)) out[name] = cornersOf(p, v, width(v));
  p.targets.forEach((t, k) => { for (const [name, v] of Object.entries(t)) out[`targets/${k}/${name}`] = cornersOf(p, v, width(v)); });
  return out;
}

describe(`${AC[8]} meshes that match in positions and indices keep the attribute that tells them apart`, () => {
  it(`${AC[8]} five pairs differing only in uv0, normals, COLOR_0, joints and weights, or one morph target re-import as ten primitives with their sources' geometry hashes, and the meshopt file decodes to each within its quantization step`, async () => {
    const e = exported();
    const receipt = receiptOf(e, 'the five pairs');
    const plain = await openGlb(readFileSync(e.out));
    const packed = await openGlb(readFileSync(e.files['packed']!));
    const steps = obj(obj(obj(receipt['outputs'], 'receipt.outputs')['packed'], 'receipt.outputs.packed')['steps'], 'receipt.outputs.packed.steps');
    const rows = arr(obj(receipt['roundtrip'], 'receipt.roundtrip')['primitives'], 'receipt.roundtrip.primitives').filter(isObject);
    const failures: string[] = [];
    const used = new Set<number>();
    for (const [item, bytes] of Object.entries(meshes())) {
      const src = await openGlb(bytes);
      const shape = shapeOf(src, 0, 0);
      const source = primitiveOf(src, 0, 0, shape);
      const want = geometryHash(source);
      const [node, ...more] = meshNodesOf(plain, item);
      const prims = node ? plain.json['meshes'][node.mesh]['primitives'].length : 0;
      if (!node || more.length > 0 || prims !== 1) { failures.push(`${item}: the export holds ${node ? 1 + more.length : 0} mesh nodes named by it, with ${prims} primitives, not one node with one primitive`); continue; }
      used.add(node.mesh);
      const got = geometryHash(primitiveOf(plain, node.mesh, 0, shape));
      if (got !== want) failures.push(`${item}: the exported primitive hashes to ${got}, its source to ${want}`);
      const row = rows.find((r) => r['item'] === item);
      if (!row || row['hash'] !== want) failures.push(`${item}: receipt.roundtrip lists ${JSON.stringify(row ?? null)}, not its source's hash ${want}`);
      const [p] = meshNodesOf(packed, item);
      if (!p) { failures.push(`${item}: the meshopt output holds no mesh node named by it`); continue; }
      const step = steps[String(p.mesh)];
      if (typeof step !== 'number' || !(step > 0)) { failures.push(`${item}: outputs.packed.steps has no step for mesh ${p.mesh}: ${JSON.stringify(step)}`); continue; }
      const wanted = streams(source);
      const decoded = streams(primitiveOf(packed, p.mesh, 0, shape));
      for (const [name, v] of Object.entries(wanted)) {
        const d = decoded[name]!;
        const worst = d.length === v.length ? v.reduce((most, x, i) => Math.max(most, Math.abs(x - d[i]!)), 0) : Infinity;
        if (!(worst <= step)) failures.push(`${item}: the meshopt output's ${name} is ${worst} from its source, past the step ${step}`);
      }
    }
    if (used.size !== 10) failures.push(`the ten items are written on ${used.size} meshes, not ten`);
    const probed = admittedMesh(probeOne(bins.gpu(), sub(dir(), 'probe'), readFileSync(e.out), 'the exported pairs'), 'the exported pairs');
    if (probed['primitives'] !== 10) failures.push(`the re-import probes ${JSON.stringify(probed['primitives'])} primitives, not ten`);
    none(failures, 'each of the ten primitives keeps its source\'s geometry through the export, the re-import and the meshopt output');
  }, TIMEOUT);

  it(`${AC[8]} a planted shares_matching_mesh exporter fails asset.roundtrip, naming the item and the attribute that differs`, () => {
    const issues = failedIssues(exported('shares_matching_mesh'), 'asset.roundtrip', 'the five pairs under shares_matching_mesh');
    const naming = issues.filter((i) => i.code === 'roundtrip.geometry' && pairs().some((p) => (i.ids.includes(`${p.name}-a`) || i.ids.includes(`${p.name}-b`)) && p.differs.test(String(i.raw['attribute']))));
    expect(naming.length, `a roundtrip.geometry issue names a pair's item and the attribute its pair differs in: ${JSON.stringify(issues.map((i) => i.raw)).slice(0, 3000)}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
