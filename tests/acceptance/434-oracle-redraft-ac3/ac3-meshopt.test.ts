import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { none, useBuild, useFolders } from '../1938/helpers.ts';
import { readGlb } from '../434/export/helpers.ts';
import {
  TIMEOUT, VALIDATOR_TOOL, assetsDoc, brief, errorsOf, exportOnce, exportedFile, isObject, pinnedValidator, receiptOf, sha256,
  type Exported, type JsonObject, type JsonValue, type Planted,
} from '../434-oracle/helpers.ts';
import { AC3, ITEM, decodedSampleGlb, meshoptOutputFailures, portedExpRuleFailures, sampleGeometryMissing } from './helpers.ts';

const show = useBuild();
const folder = useFolders();

type Json = { [key: string]: any };

async function exportDecodedSample(planted?: Planted): Promise<{ e: Exported; packedPath: string; sample: Buffer }> {
  const sample = await decodedSampleGlb();
  const evidence = folder();
  const packedPath = join(evidence, 'packed.glb');
  const document = assetsDoc('meshopt-434-redraft', [{ item: ITEM, bytes: sample }], {}, evidence);
  return { e: exportOnce(show(), evidence, document, { outputs: { packed: { file: packedPath, compress: 'meshopt' } } }, planted), packedPath, sample };
}

describe(`${AC3} meshoptimizer's exponent filter rule and the MeshoptCubeTest sample, decoded in and judged on our meshopt output`, () => {
  it(`${AC3} MeshoptCubeTest decoded by the pinned meshoptimizer exports validated before compression, and its meshopt output decodes by upstream's exponent rule to within each word's step and the receipt's step of the uncompressed file`, async () => {
    none(portedExpRuleFailures(), `${AC3}: the exponent rule as ported reproduces meshoptimizer's decodeFilterExp and encodeFilterExp numbers`);
    const { e, packedPath, sample } = await exportDecodedSample();
    expect((readGlb(sample, 'the decoded MeshoptCubeTest').json as Json)['extensionsRequired'], 'the placed sample no longer requires a meshopt extension').toEqual(['KHR_mesh_quantization']);
    expect(errorsOf(await pinnedValidator(sample, 'MeshoptCubeTest.glb')), 'the placed sample passes the pinned validator with no errors').toEqual([]);
    const plain = exportedFile(e, 'the decoded MeshoptCubeTest');
    const receipt = receiptOf(e);
    const failures: string[] = [];
    const v = receipt['validator'];
    if (!isObject(v) || v['tool'] !== VALIDATOR_TOOL || v['errors'] !== 0 || v['file'] !== sha256(plain)) failures.push(`receipt.validator is ${brief(v)}, not ${VALIDATOR_TOOL} with 0 errors on the uncompressed file ${sha256(plain)}`);
    const own = errorsOf(await pinnedValidator(plain, 'oracle.glb'));
    if (own.length) failures.push(`the pinned validator finds ${own.length} errors in the uncompressed export: ${brief(own as JsonValue, 1500)}`);
    failures.push(...(await sampleGeometryMissing(sample, plain)));
    const out = isObject(receipt['outputs']) && isObject(receipt['outputs']['packed']) ? receipt['outputs']['packed'] : {};
    if (!existsSync(packedPath)) failures.push('the export wrote no meshopt output at outputs.packed.file');
    else {
      const packed = readFileSync(packedPath);
      if (out['file'] !== sha256(packed) || out['compress'] !== 'meshopt') failures.push(`receipt.outputs.packed is ${brief(out)}, not compress meshopt with file ${sha256(packed)}`);
      failures.push(...(await meshoptOutputFailures(plain, packed, isObject(out['steps']) ? out['steps'] : {})));
    }
    none(failures, `${AC3}: the decoded MeshoptCubeTest's meshopt output`);
  }, TIMEOUT);

  it(`${AC3} a planted meshopt_one_step_off exporter fails asset.roundtrip on the decoded MeshoptCubeTest, naming the mesh, and writes no file`, async () => {
    const { e, packedPath } = await exportDecodedSample('meshopt_one_step_off');
    const failures: string[] = [];
    if (e.reply['outcome'] !== 'failed' || e.reply['code'] !== 'asset.roundtrip') failures.push(`the planted export answers ${brief(e.reply, 2500)}, not failed asset.roundtrip`);
    const left = [e.out, packedPath].filter((f) => existsSync(f));
    if (left.length) failures.push(`the failed export left ${left.length} file(s)`);
    const issues = (Array.isArray(e.reply['issues']) ? e.reply['issues'] : []).filter(isObject);
    const namesMesh = (i: JsonObject): boolean =>
      (typeof i['mesh'] === 'number' && Number.isInteger(i['mesh']) && i['mesh'] >= 0) || (typeof i['mesh'] === 'string' && i['mesh'] !== '') || /\/meshes\/\d+/.test(String(i['path'] ?? ''));
    const naming = issues.filter((i) => i['code'] === 'roundtrip.quantization' && Array.isArray(i['ids']) && i['ids'].includes(ITEM) && namesMesh(i));
    if (naming.length === 0) failures.push(`no roundtrip.quantization issue holds ${ITEM} in ids and names a mesh: ${brief(issues as JsonValue, 2500)}`);
    none(failures, `${AC3}: meshopt_one_step_off on the decoded MeshoptCubeTest`);
  }, TIMEOUT);
});
