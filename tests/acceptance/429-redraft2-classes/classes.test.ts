import { describe, it } from 'vitest';
import {
  canonicalCall, checkCall, computeOperator, failsNaming, issuesOf, none, passItem, passOperator, passParams, requireMetal, run,
  scenePayload, shown, step, useBin, useOut, writeJson, type JsonObject, type Size,
} from './helpers.ts';

const bin = useBin();
const out = useOut();

const SIZE: Size = [64, 64];
const INTEGER_OP = 'count-by-integers';
const MULTIPLY_OP = 'red-by-multiply';
const MULTIPLY_STEP = 'scale_red';
const OBJECT_ID_OP = 'pick-by-object-id';
const OBJECT_ID_INPUT = 'picked';

const integerSteps: JsonObject = {
  e: step('element@1'),
  k: step('const@1', { value: 3, type: 'u32' }),
  m: step('mul@1', { a: 'e', b: 'k' }),
  w: step('write@1', { buf: 'out', i: 'e', v: 'm' }),
};

const multiplySteps: JsonObject = {
  half: step('const@1', { value: [0.3, 0, 0, 0], type: 'vec4' }),
  two: step('const@1', { value: [2, 2, 2, 2], type: 'vec4' }),
  [MULTIPLY_STEP]: step('mul@1', { a: 'half', b: 'two' }),
};

const objectIdInputs: JsonObject = {
  [OBJECT_ID_INPUT]: { type: 'texture<u32>', from: { texture: { target: { op: 'core', output: 'object_id' } } } },
};
const objectIdSteps: JsonObject = {
  corner: step('const@1', { value: [0, 0], type: 'vec2<i32>' }),
  texel: step('load@1', { tex: OBJECT_ID_INPUT, ixy: 'corner' }),
  id: step('split@1', { x: 'texel', pick: 'x' }),
  e: step('element@1'),
  w: step('write@1', { buf: 'out', i: 'e', v: 'id' }),
};

const multiplyParams = (extra: JsonObject = {}): JsonObject =>
  passParams('Adds red to the frame through one f32 multiply.', multiplySteps, MULTIPLY_STEP, extra);

function scene(withPass?: JsonObject): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'orthographic', position: [0, 0, 20], target: [0, 0, 0], view_width: 6.4, near: 0.1, far: 100 } },
    sky: { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } },
    grey: { kind: 'material@1', params: { base_color: [0.4, 0.4, 0.4, 1], unlit: true } },
    wall: { kind: 'mark.box@1', params: { size: [20, 20, 0.2] }, at: { pos: [0, 0, 0] }, material: 'grey' },
  };
  if (withPass) items[MULTIPLY_OP] = passItem(withPass);
  return scenePayload('A grey wall', SIZE, items);
}

function classOf(reply: JsonObject): string {
  return typeof reply['class'] === 'string' ? reply['class'] : `no class (${shown(reply)})`;
}

function computedClassProblems(id: string, reply: JsonObject, want: string): string[] {
  const problems: string[] = [];
  if (reply['outcome'] === 'refused' && issuesOf(reply).some((i) => i['code'] !== 'operator_compile')) problems.push(`${id}, undeclared, is refused by the check: ${shown(reply['issues'])}`);
  if (classOf(reply) !== want) problems.push(`${id} computes as ${classOf(reply)}, not ${want}`);
  return problems;
}

function refusedNotExactProblems(id: string, reply: JsonObject, naming: string, what: string): string[] {
  if (reply['outcome'] !== 'refused') return [`${id} declared exact is ${String(reply['outcome'])}, not refused with not_exact naming ${what} ${naming}: ${shown(reply)}`];
  const notExact = issuesOf(reply).filter((i) => i['code'] === 'not_exact');
  if (notExact.length === 0) return [`${id} declared exact is refused without not_exact: ${shown(reply['issues'])}`];
  if (!notExact.some((i) => JSON.stringify(i).includes(naming))) return [`${id} declared exact is refused with not_exact, but no not_exact issue names ${what} ${naming}: ${shown(notExact)}`];
  return [];
}

function classProblems(planted?: string): string[] {
  const dir = out();
  const replies = run(bin(), dir, [
    checkCall(computeOperator(INTEGER_OP, {}, integerSteps)),
    checkCall(passOperator(MULTIPLY_OP, multiplyParams())),
    checkCall(passOperator(MULTIPLY_OP, multiplyParams({ determinism: 'exact' }))),
    checkCall(passOperator(MULTIPLY_OP, multiplyParams({ determinism: 'live_only' }))),
    checkCall(computeOperator(OBJECT_ID_OP, objectIdInputs, objectIdSteps)),
    checkCall(computeOperator(OBJECT_ID_OP, objectIdInputs, objectIdSteps, { determinism: 'exact' })),
    canonicalCall(writeJson(dir, 'without', scene()), SIZE),
    canonicalCall(writeJson(dir, 'drawn', scene(multiplyParams())), SIZE),
    canonicalCall(writeJson(dir, 'live-only', scene(multiplyParams({ determinism: 'live_only' }))), SIZE),
  ], planted);
  const [integer, multiply, multiplyExact, multiplyLive, objectId, objectIdExact, without, drawn, liveOnly] = replies as [JsonObject, JsonObject, JsonObject, JsonObject, JsonObject, JsonObject, JsonObject, JsonObject, JsonObject];
  const problems: string[] = [
    ...computedClassProblems(INTEGER_OP, integer, 'exact'),
    ...computedClassProblems(MULTIPLY_OP, multiply, 'same_machine'),
    ...refusedNotExactProblems(MULTIPLY_OP, multiplyExact, MULTIPLY_STEP, 'the step'),
    ...computedClassProblems(OBJECT_ID_OP, objectId, 'same_machine'),
    ...refusedNotExactProblems(OBJECT_ID_OP, objectIdExact, OBJECT_ID_INPUT, 'the input'),
  ];
  if (multiplyLive['outcome'] !== 'accepted') problems.push(`${MULTIPLY_OP} declared live_only is ${String(multiplyLive['outcome'])}, not accepted: ${shown(multiplyLive)}`);
  if (classOf(multiplyLive) !== 'live_only') problems.push(`${MULTIPLY_OP} declared live_only takes class ${classOf(multiplyLive)}, not live_only`);
  for (const [name, reply] of [['without the pass', without], [`with ${MULTIPLY_OP}`, drawn], [`with ${MULTIPLY_OP} declared live_only`, liveOnly]] as const) {
    if (reply['code'] !== undefined) problems.push(`the canonical render ${name} is refused: ${shown(reply)}`);
    else if (typeof reply['pixel_hash'] !== 'string' || reply['pixel_hash'] === '') problems.push(`the canonical render ${name} has no pixel hash: ${shown(reply)}`);
  }
  if (problems.length > 0) return problems;
  if (drawn['pixel_hash'] === without['pixel_hash']) problems.push(`${MULTIPLY_OP} as a same_machine pass draws nothing in the canonical render: its pixel hash is the scene's without it, so its live_only render proves no fallback`);
  if (liveOnly['pixel_hash'] !== without['pixel_hash']) problems.push(`${MULTIPLY_OP} declared live_only draws itself in the canonical render at t = 1 s: pixel hash ${String(liveOnly['pixel_hash'])}, not the fallback's ${String(without['pixel_hash'])}`);
  return problems;
}

describe('#429.776136eb determinism classes are computed from steps and inputs, and a declaration is never stronger', () => {
  it('#429.776136eb integer steps compute as exact; an f32 multiply and an object_id read compute as same_machine and declared exact are refused with not_exact naming the step and the input; declared live_only the f32 multiply checks and its canonical render draws the fallback', () => {
    requireMetal();
    none(classProblems(), 'the computed classes');
  }, 7_200_000);

  it('#429.776136eb a planted check that takes the declared class instead of the computed one (--planted takes_declared_class) accepts the exact declaration and fails, naming the operator', () => {
    requireMetal();
    failsNaming(classProblems('takes_declared_class'), `${MULTIPLY_OP} declared exact is accepted`, '--planted takes_declared_class');
  }, 7_200_000);
});
