import { after, test } from 'node:test';
import {
  ITEM, TEST_MS, checkerGlb, judgeFails, judgePasses, mapProblems, namingNode, namingPrimitive, none, quadGlb, refusedProblems, replies, sceneCall, tidy,
  treeGlb, wrapOf,
} from './helpers.mjs';

const AC2 = 'AC2 #1994.9d376ac6';
const AC5 = 'AC5 #1994.cf487e59';
const AC6 = 'AC6 #1994.60040ca1';

after(tidy);

const UINT = 5125;
const MATTE = { materials: [{ pbrMetallicRoughness: { metallicFactor: 0 } }] };
const OUTLINE = [[0.5, -0.5, 0], [-0.5, -0.5, 0], [-0.5, 0.5, 0], [0.5, 0.3, 0]];
const LOOP = [OUTLINE[0], OUTLINE[3], OUTLINE[2], OUTLINE[1]];
const OUTLINE_POINTS = [
  ...Array.from({ length: 256 }, (_, at) => [-0.5 + at / 256, -0.5, 0]),
  ...Array.from({ length: 256 }, (_, at) => [-0.5, 0.5 - at / 256, 0]),
  ...Array.from({ length: 256 }, (_, at) => [0.5 - at / 256, 0.3 + (0.2 * at) / 256, 0]),
  ...Array.from({ length: 256 }, (_, at) => [0.5, -0.5 + (0.8 * at) / 256, 0]),
];
const LEFT_OUT = [
  { model: 'Mesh_PrimitiveMode_00', mode: 0, corners: OUTLINE_POINTS },
  { model: 'Mesh_PrimitiveMode_01', mode: 1, corners: [OUTLINE[0], OUTLINE[1], OUTLINE[1], OUTLINE[2], OUTLINE[2], OUTLINE[3], OUTLINE[3], OUTLINE[0]] },
  { model: 'Mesh_PrimitiveMode_02', mode: 2, corners: LOOP },
  { model: 'Mesh_PrimitiveMode_03', mode: 3, corners: [...LOOP, OUTLINE[0]] },
  { model: 'Mesh_PrimitiveMode_07', mode: 0, corners: OUTLINE_POINTS, indices: OUTLINE_POINTS.map((_, at) => at), indexType: UINT },
  { model: 'Mesh_PrimitiveMode_08', mode: 1, corners: OUTLINE, indices: [0, 3, 3, 2, 2, 1, 1, 0], indexType: UINT },
  { model: 'Mesh_PrimitiveMode_09', mode: 2, corners: OUTLINE, indices: [0, 3, 2, 1], indexType: UINT },
  { model: 'Mesh_PrimitiveMode_10', mode: 3, corners: OUTLINE, indices: [0, 3, 2, 1, 0], indexType: UINT },
];

const admitted = { frames: [{ frame: 0 }], imports: [{ item: ITEM, sha256: '', materials: [], textures: [], dropped: [] }] };

test(`${AC2} glTF Asset Generator's Mesh_PrimitiveMode models 00 to 03 and 07 to 10, whose only primitive is points, lines, a line loop or a line strip, are each refused with mode_unread, naming the primitive`, { timeout: TEST_MS }, () => {
  const judged = (reply, { model }) => refusedProblems(reply, 'mode_unread', namingPrimitive(0, 0), model);
  const [points] = LEFT_OUT;
  judgePasses(judged({ code: 'mode_unread', reason: `items/${ITEM}/params/sha256: primitive 0/0 is points` }, points), 'a refusal with mode_unread that names the primitive');
  judgeFails(judged(admitted, points), 'is not refused', 'an import that admits the file as an empty mesh');
  judgeFails(judged({ code: 'mode_unread', reason: `items/${ITEM}/params/sha256` }, points), 'without naming the primitive 0/0', 'a refusal that names no primitive');

  const { replies: answers } = replies(LEFT_OUT.map((form) => sceneCall(quadGlb([form], MATTE), form.model)));
  none(LEFT_OUT.flatMap((form, at) => judged(answers[at], form)), 'the point and line models of Mesh_PrimitiveMode');
});

const [NEAREST, LINEAR, REPEAT, CLAMP, MIRROR] = [9728, 9729, 10497, 33071, 33648];
const WRAPS = { [REPEAT]: 'repeat', [CLAMP]: 'clamp', [MIRROR]: 'mirror' };
const settings = (name, wrapS, wrapT) => ({ model: `TextureSettingsTest's ${name}`, sampler: { magFilter: LINEAR, minFilter: 9986, wrapS, wrapT, name } });
const SAMPLERS = [
  {}, { wrapT: CLAMP }, { wrapT: MIRROR }, { wrapS: CLAMP }, { wrapS: MIRROR }, { magFilter: NEAREST }, { magFilter: LINEAR },
  { minFilter: 9728 }, { minFilter: 9729 }, { minFilter: 9984 }, { minFilter: 9985 }, { minFilter: 9986 }, { minFilter: 9987 },
  { magFilter: NEAREST, minFilter: 9728, wrapS: CLAMP, wrapT: CLAMP },
].map((sampler, at) => ({ model: `Texture_Sampler_${String(at).padStart(2, '0')}`, sampler })).concat([
  settings('DefaultSampler', REPEAT, REPEAT), settings('RepeatSClampTSampler', REPEAT, CLAMP), settings('RepeatTClampSSampler', CLAMP, REPEAT),
  settings('RepeatSMirrorTSampler', REPEAT, MIRROR), settings('RepeatTMirrorSSampler', MIRROR, REPEAT),
]);

function samplerProblems(reply, { model, sampler }) {
  const problems = mapProblems(reply, sampler.magFilter === NEAREST, model);
  const wanted = [WRAPS[sampler.wrapS ?? REPEAT], WRAPS[sampler.wrapT ?? REPEAT]];
  if (!problems.length && wrapOf(reply).join() !== wanted.join()) problems.push(`${model} imports with wrap ${wrapOf(reply).join(', ')} on its base color map, not ${wanted.join(', ')}`);
  return problems;
}

test(`${AC5} the samplers of glTF Asset Generator's Texture_Sampler models 00 to 13 and of glTF Sample Assets' TextureSettingsTest each import with filter: nearest where the sampler's magFilter is 9728 and linear where it isn't, with the sampler's wraps`, { timeout: TEST_MS }, () => {
  const kept = (sampler) => {
    const [s, t] = [WRAPS[sampler.wrapS ?? REPEAT], WRAPS[sampler.wrapT ?? REPEAT]];
    const map = { sha256: '', uv: 'uv0', wrap: s === t ? s : [s, t], ...(sampler.magFilter === NEAREST ? { filter: 'nearest' } : {}) };
    return { frames: [{ frame: 0 }], imports: [{ item: ITEM, materials: [{ index: 0, params: { maps: { base_color: map } } }], dropped: [] }] };
  };
  for (const entry of SAMPLERS) judgePasses(samplerProblems(kept(entry.sampler), entry), `an import that keeps ${entry.model}'s magnification filter and wraps`);
  const [nearest, clamped] = [SAMPLERS[5], SAMPLERS[13]];
  judgeFails(samplerProblems(kept({}), nearest), 'imports with filter undefined on its base color map, not nearest', 'an import that ignores the filter');
  judgeFails(samplerProblems(kept({ magFilter: NEAREST }), SAMPLERS[6]), 'imports with filter "nearest" on its base color map, not linear', 'an import that reads every filter as nearest');
  judgeFails(samplerProblems(kept({ magFilter: NEAREST }), clamped), 'imports with wrap repeat, repeat on its base color map, not clamp, clamp', 'an import that drops the wraps');

  const { replies: answers } = replies(SAMPLERS.map(({ sampler }, at) => sceneCall(checkerGlb(sampler), `sampler-${at}`)));
  none(SAMPLERS.flatMap((entry, at) => samplerProblems(answers[at], entry)), 'the samplers of Texture_Sampler and TextureSettingsTest');
});

const NODE_FILES = [
  { model: 'node_parent_override.gltf', children: [[2], [2], []], roots: [0, 1], reachedTwice: 2 },
  { model: 'node_loop.gltf', children: [[1], [2], [0]], roots: [0], reachedTwice: 0 },
];

test(`${AC6} glTF Validator's node_parent_override.gltf, whose node 2 has two parents, and node_loop.gltf, whose three nodes list each other in a ring, are each refused with node_two_parents, naming the node reached twice`, { timeout: TEST_MS }, () => {
  const judged = (reply, { model, reachedTwice }) => refusedProblems(reply, 'node_two_parents', namingNode(reachedTwice), model);
  const [override, loop] = NODE_FILES;
  judgePasses(judged({ code: 'node_two_parents', reason: `items/${ITEM}/params/sha256: node 2 is reached twice` }, override), 'a refusal with node_two_parents that names node 2');
  judgeFails(judged(admitted, override), 'is not refused', 'an import that admits the file');
  judgeFails(judged({ code: 'out_of_range', reason: `items/${ITEM}/params/sha256: node_two_parents: node 2 is reached twice` }, override), 'not with node_two_parents', 'a refusal under another code');
  judgeFails(judged({ code: 'node_two_parents', reason: `items/${ITEM}/params/sha256: node 2 is reached twice` }, loop), 'without naming node 0', 'a refusal that names another node');

  const { replies: answers } = replies(NODE_FILES.map(({ model, children, roots }) => sceneCall(treeGlb(children, false, roots), model.replace('.gltf', ''))));
  none(NODE_FILES.flatMap((file, at) => judged(answers[at], file)), 'the two node files of the validator');
});
