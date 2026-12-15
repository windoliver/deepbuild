import { join } from 'node:path';
import { describe, it } from 'vitest';
import { none, useBuild, useFolders } from '../../1938/helpers.ts';
import {
  AC, CAMERA, TIMEOUT, VALIDATOR_TOOL, arr, brief, exportReplies, houseDoc, markBox, material, obj, readingOf, receiptOf, sceneOf, storedBytes, validate,
  writtenFile, type ExportCall, type JsonObject, type JsonValue, type ValidatorReading,
} from './helpers.ts';

const show = useBuild();
const folder = useFolders();

function slideDoc(): JsonObject {
  return sceneOf('slide-434', {
    cam: CAMERA,
    oak: material({ base_color: [0.5, 0.35, 0.2, 1], roughness: 0.7 }),
    steel: material({ base_color: [0.6, 0.6, 0.62, 1], metallic: 1, roughness: 0.3 }),
    sled: markBox([1, 0.4, 0.6], [0, 0.2, 0], { material: 'oak' }),
    knob: { kind: 'ball@1', params: { radius: 0.3, segments: 24 }, at: { pos: [2, 0.3, 1] }, material: 'steel' },
    rail: markBox([6, 0.05, 0.1], [2, 0.025, -0.5], { material: 'steel' }),
  }, {
    transport: { span: '2s' },
    channels: { slide: { target: 'items/sled/at/pos/0', type: 'f32', keys: { k0: { t: '0s', value: 0, interp: 'linear' }, k1: { t: '2s', value: 4, interp: 'linear' } } } },
  });
}

function countFailures(what: string, receipt: JsonObject, reading: ValidatorReading, whose: string): string[] {
  const info = reading.info;
  const clips = Object.keys(obj(receipt['clips'] ?? {}, `${what}: receipt.clips`)).length;
  const triangles = arr(receipt['triangles'], `${what}: receipt.triangles`)[0];
  const pairs: [string, JsonValue | undefined, string, JsonValue | undefined][] = [
    ['totalTriangleCount', info['totalTriangleCount'], 'triangles[0]', triangles],
    ['totalVertexCount', info['totalVertexCount'], 'vertices', receipt['vertices']],
    ['maxUVs', info['maxUVs'], 'uv_sets', receipt['uv_sets']],
    ['materialCount', info['materialCount'], 'materials', receipt['materials']],
    ['animationCount', info['animationCount'], 'the number of clips', clips],
  ];
  return pairs.flatMap(([theirs, a, ours, b]) => (typeof a === 'number' && a === b ? [] : [`${what}: ${whose}'s ${theirs} is ${brief(a)}, the receipt's ${ours} ${brief(b)}`]));
}

describe(`${AC[4]} the validator's own counts equal the receipt's`, () => {
  it(`${AC[4]} the house and a scene with a sampled clip each report triangles, vertices, UV sets, materials and animations in the pinned validator's report equal to their receipts`, async () => {
    const failures: string[] = [];
    const cases: [string, JsonObject, ExportCall][] = [
      ['house.glb', houseDoc(), { out: '' }],
      ['slide.glb', slideDoc(), { out: '', gltf: { keep: { ids: 'extras' }, clips: { slide: { span: [0, 2], sample: [10, 1], loop: false } } } }],
    ];
    for (const [name, document, call] of cases) {
      const evidence = folder();
      const out = join(evidence, name);
      const [reply] = exportReplies(show(), evidence, document, [{ ...call, out }]);
      const receipt = receiptOf(reply!, name);
      const file = writtenFile(out, receipt, name);
      const v = obj(receipt['validator'], `${name}: receipt.validator`);
      if (v['tool'] !== VALIDATOR_TOOL) failures.push(`${name}: receipt.validator.tool is ${brief(v['tool'])}, not ${VALIDATOR_TOOL}`);
      const stored = readingOf(JSON.parse(storedBytes(evidence, v['report'], `${name}'s validator report`).toString('utf8')) as JsonObject);
      if (stored.version !== '2.0.0-dev.3.10') failures.push(`${name}: the stored report is from validator ${stored.version}, not 2.0.0-dev.3.10`);
      const own = await validate(file, name);
      if (name === 'slide.glb' && own.info['animationCount'] !== 1) failures.push(`slide.glb: the pinned validator counts ${brief(own.info['animationCount'])} animations, where the export was asked for one clip`);
      failures.push(...countFailures(name, receipt, stored, 'the stored report'), ...countFailures(name, receipt, own, 'the pinned validator run on the written file'));
    }
    none(failures, `${AC[4]}: the receipts' counts against the validator's`);
  }, TIMEOUT);
});
