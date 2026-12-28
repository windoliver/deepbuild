import { describe, it } from 'vitest';
import { none, useBuild, useFolders } from '../1938/helpers.ts';
import { readingOf, storedBytes } from '../434/export/helpers.ts';
import {
  AC, TIMEOUT, VALIDATOR_REPO, assetsDoc, brief, exportOnce, exportedFile, glb, isObject, pinnedValidator, receiptOf, upstreamJson, type JsonObject, type JsonValue,
} from './helpers.ts';

const show = useBuild();
const folder = useFolders();

const VALID = {
  gltf: { ...VALIDATOR_REPO, path: 'test/base/data/mesh/valid.gltf', sha256: 'f62aa653ffd9722dc6996c9ab4ddaa47c6682b65a049610230ded68ec1421cf9', size: 2178 },
  report: { ...VALIDATOR_REPO, path: 'test/base/data/mesh/valid.gltf.report.json', sha256: '1ecda4fa4854ef42063dd32d0d6d05231283d4756c4e863b34efd67247ab17c6', size: 895 },
};
const COUNTS = ['totalTriangleCount', 'totalVertexCount', 'maxUVs', 'materialCount', 'animationCount'] as const;

function receiptCounts(receipt: JsonObject): Record<(typeof COUNTS)[number], JsonValue | undefined> {
  return {
    totalTriangleCount: Array.isArray(receipt['triangles']) ? receipt['triangles'][0] : undefined,
    totalVertexCount: receipt['vertices'],
    maxUVs: receipt['uv_sets'],
    materialCount: receipt['materials'],
    animationCount: receipt['clips'] === undefined ? 0 : isObject(receipt['clips']) ? Object.keys(receipt['clips']).length : undefined,
  };
}

describe(`${AC[4]} upstream base_test.dart's info counts, on our export`, () => {
  it(`${AC[4]} valid.gltf exported by deep-show gives triangles, vertices, UV sets, materials and animations equal to upstream's stored report, in its receipt, its stored report and the pinned validator's run`, async () => {
    const upstream = await upstreamJson(VALID.gltf);
    const info = (await upstreamJson(VALID.report))['info'] as JsonObject;
    const evidence = folder();
    const source = glb({ ...upstream, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'valid', mesh: 0 }] });
    const e = exportOnce(show(), evidence, assetsDoc('counts-434', [{ item: 'valid', bytes: source }], {}, evidence), {});
    const file = exportedFile(e, 'valid.gltf');
    const receipt = receiptOf(e);
    const ours = receiptCounts(receipt);
    const own = (await pinnedValidator(file, 'valid.glb')).info;
    const v = receipt['validator'];
    const stored = isObject(v) ? readingOf(JSON.parse(storedBytes(evidence, v['report'], 'the stored validator report').toString('utf8')) as JsonObject).info : {};
    const failures = COUNTS.flatMap((key) => [
      ...(ours[key] === info[key] ? [] : [`the receipt's ${key} reading is ${brief(ours[key])}, upstream's report ${brief(info[key])}`]),
      ...(own[key] === info[key] ? [] : [`the pinned validator's ${key} on our file is ${brief(own[key])}, upstream's report ${brief(info[key])}`]),
      ...(stored[key] === info[key] ? [] : [`the stored report's ${key} is ${brief(stored[key])}, upstream's report ${brief(info[key])}`]),
    ]);
    none(failures, `${AC[4]}: valid.gltf's counts`);
  }, TIMEOUT);
});
