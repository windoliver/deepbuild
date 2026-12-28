import { describe, it } from 'vitest';
import { none, useBuild, useFolders } from '../1938/helpers.ts';
import { useDir, useGpu } from '../423/helpers.ts';
import { admittedMesh, probeOne } from '../435/import/helpers.ts';
import {
  AC, GENERATOR_REPO, TIMEOUT, assetsDoc, brief, exportOnce, exportedFile, farthest, isObject, localOf, multiply, packGltf, rejection, upstreamFile,
  withoutTextures, type JsonObject, type M4, type Planted,
} from './helpers.ts';

const show = useBuild();
const gpu = useGpu();
const folder = useFolders();
const dir = useDir();

const DIR = 'Output/Positive/Node_Attribute';
const BIN = { sha256: '48ae02ee2ec0c50e5e72c8b2ca22fcf25237e944a28f27d91152a36bce13eba7', size: 2608 };
const MODELS = {
  n05: { gltf: { ...GENERATOR_REPO, path: `${DIR}/Node_Attribute_05.gltf`, sha256: '4c4c7cca89b13c7e54081b29a4086c3bc264ce3dccca6c489115a5aa55aa1b02', size: 2871 }, bin: { ...GENERATOR_REPO, path: `${DIR}/Node_Attribute_05.bin`, ...BIN } },
  n07: { gltf: { ...GENERATOR_REPO, path: `${DIR}/Node_Attribute_07.gltf`, sha256: '65f1fea4324ec4f874d3a664f46c01ee3121ec2799ddf83c181238af50415610', size: 3007 }, bin: { ...GENERATOR_REPO, path: `${DIR}/Node_Attribute_07.bin`, ...BIN } },
  n08: { gltf: { ...GENERATOR_REPO, path: `${DIR}/Node_Attribute_08.gltf`, sha256: 'd2701b035b2341898f3ba0e1f287473e2d95cd69d74adaf263237216f83a322b', size: 3052 }, bin: { ...GENERATOR_REPO, path: `${DIR}/Node_Attribute_08.bin`, ...BIN } },
};
type Item = keyof typeof MODELS;
const NEAR = 1e-6;

type Json = { [key: string]: any };
interface Model { item: Item; bytes: Buffer; node1: M4 }
async function models(): Promise<Model[]> {
  const out: Model[] = [];
  for (const [item, pins] of Object.entries(MODELS) as [Item, (typeof MODELS)[Item]][]) {
    const json = JSON.parse((await upstreamFile(pins.gltf)).toString('utf8')) as Json;
    const node0 = (json['nodes'] as Json[]).findIndex((n) => n['name'] === 'Node0');
    const node1 = (json['nodes'] as Json[]).findIndex((n) => n['name'] === 'Node1');
    out.push({ item, bytes: packGltf(withoutTextures(json as JsonObject), await upstreamFile(pins.bin)), node1: multiply(localOf(json['nodes'][node0]), localOf(json['nodes'][node1])) });
  }
  return out;
}
function exportModels(ms: Model[], planted?: Planted) {
  const evidence = folder();
  return exportOnce(show(), evidence, assetsDoc('node-attribute-434', ms.map((m) => ({ item: m.item, bytes: m.bytes })), {}, evidence), {}, planted);
}
function upstreamFailures(file: Buffer, ms: Model[]): string[] {
  const rows = ((admittedMesh(probeOne(gpu(), dir(), file, 'the exported Node_Attribute models'), 'the exported Node_Attribute models')['ids'] ?? []) as Json[]).filter(isObject);
  const failures: string[] = [];
  const worlds = new Map<Item, M4>();
  for (const m of ms) {
    const row = rows.find((r) => `${String(r['id'])} ${String(r['name'] ?? '')}`.includes(m.item) && /Node1/.test(`${String(r['id'])} ${String(r['name'] ?? '')}`));
    if (!row || !Array.isArray(row['world'])) { failures.push(`${m.item}: the re-import lists no node for upstream's Node1: ${brief(rows.map((r) => String(r['id'])))}`); continue; }
    const world = (row['world'] as number[]).map(Number);
    worlds.set(m.item, world);
    const off = farthest(world, m.node1);
    if (!(off <= NEAR)) failures.push(`${m.item}: Node1 re-imports with world ${brief(world)}, ${off} from upstream's ${brief(m.node1)}`);
  }
  const a = worlds.get('n07');
  const b = worlds.get('n08');
  if (a && b && !(farthest(a, b) <= NEAR)) failures.push(`Node_Attribute_07 and _08 don't draw alike: their Node1 worlds differ by ${farthest(a, b)}`);
  return failures;
}

describe(`${AC[10]} the asset generator's Node_Attribute models, on our export and re-import`, () => {
  it(`${AC[10]} models 05, 07 and 08 exported and re-imported keep Node1 where upstream puts it, 07 and 08 alike; a planted quaternion_wxyz exporter is rejected, naming Node1`, async () => {
    const ms = await models();
    const file = exportedFile(exportModels(ms), 'the Node_Attribute models');
    const failures = upstreamFailures(file, ms);
    failures.push(...(await rejection(exportModels(ms, 'quaternion_wxyz'), ['asset.roundtrip'], /Node1/, (f) => upstreamFailures(f, ms))));
    none(failures, `${AC[10]}: Node_Attribute 05, 07 and 08 through our export`);
  }, TIMEOUT);
});
