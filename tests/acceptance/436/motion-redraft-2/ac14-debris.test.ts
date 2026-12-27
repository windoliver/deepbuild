import { join } from 'node:path';
import { expect, it } from 'vitest';
import { none, useBuild, useFolders } from '../../1938/helpers.ts';
import { physics, prebuild } from '../../2009/helpers.ts';
import { accessorValues, readGlb } from '../../434/export/helpers.ts';
import { DEBRIS_CLIP, DEBRIS_FRAMES, DEBRIS_RATE, STEPS_A_FRAME, WORLD, debrisDocument, fracturedBlock, keepInStore, type Pose, type V3 } from './fixtures.ts';
import { AC, TIMEOUT, brief, exportCall, importedAt, isObject, presentCall, presented, presentedThenMorphTargetProfile, run, scenarioOf, writtenGlb, type JsonObject } from './helpers.ts';
import { debrisFailures } from './judges.ts';

const bin = useBuild();
prebuild();
const folder = useFolders();
const LIMIT_M = 1e-4;
const SAMPLED = [3, 8, 11, 14, 17, 20, 24, 29, 35, 41, 48, 55, 62, 70, 78, 87, 95, 104, 112, 119];

function verticesOf(pieces: Buffer, node: number): V3[] {
  const g = readGlb(pieces, 'the fracture job\'s pieces');
  const flat = accessorValues(g, g.json.meshes![g.json.nodes![node]!.mesh!]!.primitives[0]!.attributes['POSITION']!);
  return Array.from({ length: flat.length / 3 }, (_, k) => flat.slice(3 * k, 3 * k + 3) as V3);
}
function bakedPoses(document: JsonObject): Record<string, Pose[]> {
  const [baked] = physics([{ call: 'bake', scene: document, world: WORLD, steps: DEBRIS_FRAMES * STEPS_A_FRAME, every: STEPS_A_FRAME }]);
  expect(baked!['ok'], `deep-physics bakes the world of the exported document: ${brief(baked)}`).toBe(true);
  expect(isObject(baked!['bodies']), 'the bake lists its bodies').toBe(true);
  return baked!['bodies'] as unknown as Record<string, Pose[]>;
}

it(`${AC[14]} each piece of a fractured block a ball breaks up is imported as one mesh object whose vertices are the physics bake's within 1e-4 m at ${SAMPLED.length} sampled times`, async () => {
  const evidence = folder();
  const made = fracturedBlock();
  const document = debrisDocument(made, keepInStore(evidence, made.pieces));
  const profile = presentedThenMorphTargetProfile(bin(), evidence, document, 'the debris');
  const file = join(evidence, 'debris.shattered.glb');
  const clips: JsonObject = { [DEBRIS_CLIP]: { span: [0, DEBRIS_FRAMES / DEBRIS_RATE], sample: [DEBRIS_RATE, 1] } };
  const [shown, exported] = run(bin(), scenarioOf(evidence, [presentCall(document), exportCall(join(evidence, 'debris.glb'), { clips, outputs: { shattered: { profile, file } } })]));
  presented(shown, 'the debris');
  const poses = bakedPoses(document);
  const pieces = made.shards.map(({ id }, node) => ({ id, vertices: verticesOf(made.pieces, node), poses: poses[id]! }));
  none(pieces.flatMap(({ id, poses: p }) => (Math.hypot(...[0, 1, 2].map((k) => p.at(-1)!.pos[k]! - p[0]!.pos[k]!)) > 0.1 ? [] : [`${id} moves under 0.1 m in the bake`])), 'the ball breaks the block up');
  const samples = await importedAt(writtenGlb(exported, 'shattered', file), [0, ...SAMPLED.map((frame) => frame / DEBRIS_RATE)], DEBRIS_RATE);
  none(debrisFailures(samples, SAMPLED, pieces, LIMIT_M), 'the imported pieces against the physics bake');
}, TIMEOUT);
