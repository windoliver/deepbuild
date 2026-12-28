import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'vitest';
import { plain } from '../../../../packages/jobs/engine/check/decode.mjs';
import { none, useBuild, useFolders } from '../../1938/helpers.ts';
import {
  AC, TIMEOUT, brief, exportReplies, houseDoc, isObject, outputRow, quantizationFailures, readGlb, receiptOf, writtenOutput, type JsonObject, type JsonValue,
} from './helpers.ts';

const show = useBuild();
const folder = useFolders();

describe(`${AC[19]} compress: draco output decodes within its quantization step`, () => {
  it(`${AC[19]} the house's draco output, decoded by the round trip's pinned draco3d 1.5.9 decoder, puts every position within 14 bits over its mesh's bounds of the uncompressed file's`, async () => {
    const evidence = folder();
    const out = join(evidence, 'house.glb');
    const packedPath = join(evidence, 'house-draco.glb');
    const [reply] = exportReplies(show(), evidence, houseDoc(), [{ out, outputs: { packed: { profile: 'gltf', file: packedPath, compress: 'draco' } } }]);
    const receipt = receiptOf(reply!, 'the house');
    const packed = writtenOutput(receipt, 'packed', packedPath);
    const failures: string[] = [];
    const row = outputRow(receipt, 'packed');
    if (row['compress'] !== 'draco') failures.push(`receipt.outputs.packed.compress is ${brief(row['compress'])}, not draco`);
    failures.push(...quantizationFailures(readFileSync(out), await plain(packed), readGlb(packed, 'house-draco.glb').json));
    none(failures, `${AC[19]}: the house's draco output`);
  }, TIMEOUT);

  it(`${AC[19]} a planted draco_one_step_past twin fails the round trip, naming the mesh`, () => {
    const evidence = folder();
    const [reply] = exportReplies(show(), evidence, houseDoc(), [{ out: join(evidence, 'house.glb'), outputs: { packed: { profile: 'gltf', file: join(evidence, 'house-draco.glb'), compress: 'draco' } } }], 'draco_one_step_past');
    const failures: string[] = [];
    if (reply!['outcome'] !== 'failed' || reply!['code'] !== 'asset.roundtrip') failures.push(`the planted export answers ${brief(reply, 2000)}, not failed asset.roundtrip`);
    const issues = (Array.isArray(reply!['issues']) ? reply!['issues'] : []).filter(isObject);
    const naming = issues.filter((i: JsonObject) => i['code'] === 'roundtrip.quantization' && Number.isInteger(i['mesh']) && Array.isArray(i['ids']) && i['ids'].length > 0);
    if (naming.length === 0) failures.push(`no roundtrip.quantization issue names a mesh by its index and its items: ${brief(issues as JsonValue, 2000)}`);
    none(failures, `${AC[19]}: draco_one_step_past`);
  }, TIMEOUT);
});
