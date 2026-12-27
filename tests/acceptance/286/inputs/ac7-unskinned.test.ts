import { describe, it } from 'vitest';
import {
  AC7, SIZE, TIMEOUT, drawnFrame, f32, finalPixels, materialOf, mentions, meshItem, none, operator, refusedWithCode, requireMetal, runGpu, sceneDoc,
  shown, step, tilde, useBin, useDir, vec3, view3d, writeAsset, writeJson, type JsonObject,
} from './helpers.ts';
import { BONE, patchGlb } from './patch.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const BALL = 'ball';
const RIG = 'skinned_patch';
const INPUT = 'lid_bone';
const SHEAR = 0.04;
const ball = (material: string): JsonObject => ({ kind: 'ball@1', params: { radius: 0.12, segments: 64 }, at: { pos: [0.03, 0.02, 0], rot: [20, 35, 0] }, material });

const shearSteps = (nx: JsonObject): JsonObject => ({
  nx, sy: step('mul@1', { a: 'nx', b: SHEAR }), zero: f32(0), o: step('compose@1', { x: 'zero', y: 'sy', z: 'zero' }), c: vec3([0.8, 0.5, 0.4]),
});
const ABOUT = `Lifts each vertex ${SHEAR} m along the ball's own y per unit of its stored normal's x.`;
const shearInObject = operator(ABOUT, {
  space: 'object', offsetMax: 0.05,
  steps: { n: step('normal@1', { space: 'object' }), ...shearSteps(step('split@1', { x: 'n', pick: 'x' })) },
  outputs: { vertex_offset: 'o', base_color: 'c' },
});
const shearInBind = operator(ABOUT, {
  space: 'bind', offsetMax: 0.05,
  inputs: { bn: { from: { bind: 'normal' }, type: 'vec3' } },
  steps: shearSteps(step('split@1', { x: 'bn', pick: 'x' })),
  outputs: { vertex_offset: 'o', base_color: 'c' },
});
const boneOp = operator(`Moves each vertex 1 cm along the x column of ${RIG}#${BONE}'s rest-relative matrix, which is identity at rest.`, {
  space: 'bind', offsetMax: 0.05,
  inputs: { [INPUT]: { from: { bone: { of: `${RIG}#${BONE}`, what: 'rest_relative' } }, type: 'mat4x4' } },
  steps: {
    e: step('const@1', { value: [0.01, 0, 0, 0], type: 'vec4' }), m: step('mul@1', { a: INPUT, b: 'e' }),
    x: step('split@1', { x: 'm', pick: 'x' }), y: step('split@1', { x: 'm', pick: 'y' }), z: step('split@1', { x: 'm', pick: 'z' }),
    o: step('compose@1', { x: 'x', y: 'y', z: 'z' }), c: vec3([0.8, 0.5, 0.4]),
  },
  outputs: { vertex_offset: 'o', base_color: 'c' },
});

function pixelGaps(a: Uint8Array, b: Uint8Array): string[] {
  if (a.length !== b.length) return [`the two final targets hold ${a.length} and ${b.length} bytes`];
  let differing = 0; let first = -1;
  for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2] || a[i + 3] !== b[i + 3]) { differing++; if (first < 0) first = i; }
  if (differing === 0) return [];
  const px = first / 4;
  return [`${differing} of ${SIZE[0] * SIZE[1]} pixels differ, the first at (${px % SIZE[0]}, ${Math.floor(px / SIZE[0])}): ${Array.from(a.subarray(first, first + 4)).join(',')} under object, ${Array.from(b.subarray(first, first + 4)).join(',')} under bind`];
}

describe(`${AC7} vertex_space: bind on a builder item with no skin and no targets`, () => {
  it(`${AC7} on a turned and moved ball@1, an operator shearing each vertex by its stored normal under vertex_space: bind, read from bind_normal, draws the final target byte for byte as the same shear under vertex_space: object, read from normal@1 in object space`, () => {
    requireMetal();
    const out = dir();
    const doc = (op: JsonObject, name: string): string => writeJson(out, name, sceneDoc('ball-shear', { shear: op, shear_mat: materialOf('shear'), [BALL]: ball('shear_mat') }));
    const [inObject, inBind] = runGpu(gpu(), out, [view3d({ doc: doc(shearInObject, 'in-object') }), view3d({ doc: doc(shearInBind, 'in-bind') })]);
    const a = drawnFrame(inObject!, 'the ball under vertex_space: object');
    const b = drawnFrame(inBind!, 'the ball under vertex_space: bind');
    const failures = [a, b].filter((f): f is string => typeof f === 'string');
    if (failures.length === 0) failures.push(...pixelGaps(finalPixels(out, a as JsonObject, 'under object'), finalPixels(out, b as JsonObject, 'under bind')));
    none(failures, 'vertex_space: bind on the unskinned ball against vertex_space: object');
  }, TIMEOUT);

  it(`${AC7} a bone input under vertex_space: bind is refused at check on the ball@1, naming the input ${INPUT}, while the same operator on a skinned glb item draws`, () => {
    requireMetal();
    const out = dir();
    const asset = writeAsset(out, patchGlb().glb);
    const assets = { [asset.sha]: asset.path };
    const doc = (rigMat: string, ballMat: string, name: string): string => writeJson(out, name, sceneDoc('bone-input', {
      bone_op: boneOp, bone_mat: materialOf('bone_op'), plain_mat: materialOf(), [RIG]: meshItem(asset.sha, rigMat), [BALL]: ball(ballMat),
    }, asset.sha));
    const [onRig, onBall] = runGpu(gpu(), out, [view3d({ doc: doc('bone_mat', 'plain_mat', 'on-rig'), assets }), view3d({ doc: doc('plain_mat', 'bone_mat', 'on-ball'), assets })]);
    const failures: string[] = [];
    const rig = drawnFrame(onRig!, `the bone input on the skinned ${RIG}`);
    if (typeof rig === 'string') failures.push(rig);
    if (!refusedWithCode(onBall!)) failures.push(`the bone input on ${BALL}, which has no skin and no targets, is not refused at check: ${tilde(shown(onBall!, 600))}`);
    else if (!mentions(onBall!, INPUT)) failures.push(`the refusal of the bone input on ${BALL} doesn't name the input ${INPUT}: ${tilde(shown(onBall!, 800))}`);
    none(failures, `a bone input on the unskinned ${BALL} and on the skinned ${RIG}`);
  }, TIMEOUT);
});
