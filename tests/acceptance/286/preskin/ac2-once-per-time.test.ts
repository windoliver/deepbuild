import { describe, expect, it } from 'vitest';
import { passCountDoc } from '../../526/gpu/helpers.ts';
import { walker } from '../../526/gpu/walker.ts';
import {
  AC, ITEM, TIMEOUT, characterCall, failsNaming, frameAt, framesOf, materialWith, none, onceInPreskin, pushOperator, requireMetal, runGpu, useBin, useDir,
  vertexStepsOf, withOperators, type JsonObject, type Planted,
} from './helpers.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const VERTICES = 10_000;
const PASSES = 8;
const OP = 'bind_push';
const character = walker({ vertices: VERTICES });

const eightPassDoc = (sha: string): JsonObject => withOperators(passCountDoc(sha), { [OP]: pushOperator(0.002), bind_mat: materialWith(OP) }, { [ITEM]: 'bind_mat' });

function countRows(planted?: Planted): ReturnType<typeof vertexStepsOf> {
  const out = dir();
  const call = characterCall(out, character.glb, 'eight-passes', eightPassDoc, { fps: 20, from: 7, frames: 1, capture: 'every', targets: ['final', 'ids'], counts: true });
  const [reply] = runGpu(gpu(), out, [call], planted);
  const what = `one frame of the walker${planted ? ` under ${planted}` : ''}`;
  return vertexStepsOf(frameAt(framesOf(reply!, what), 7, what), what);
}

describe(`${AC[2]} a bind-space operator's vertex steps run once per evaluated time`, () => {
  it(`${AC[2]} a walking 10,000-vertex character whose operator runs in bind space, drawn by the prepass, color, object ID, 3 cascades and 2 spot maps in one frame, runs its vertex steps on 10,000 vertices over the frame's dispatches, all in the pre-skin`, () => {
    expect(character.vertices, 'the fixture has 10,000 vertices').toBe(VERTICES);
    requireMetal();
    none(onceInPreskin(countRows(), ITEM, OP, VERTICES, 'one frame'), 'the vertex steps over the frame');
  }, TIMEOUT);

  it(`${AC[2]} the planted program that runs the vertex steps in each pass's vertex stage, vertex_steps_per_pass, counts 80,000 vertices over 8 passes and fails, naming the passes`, () => {
    requireMetal();
    const rows = countRows('vertex_steps_per_pass').filter((r) => r.item === ITEM && r.op === OP);
    const passes = [...new Set(rows.map((r) => r.pass))];
    expect({ passes: passes.length, vertices: rows.reduce((s, r) => s + r.vertices, 0) }, `the twin runs the steps in each of its passes ${passes.join(', ')}`).toEqual({ passes: PASSES, vertices: PASSES * VERTICES });
    failsNaming(onceInPreskin(rows, ITEM, OP, VERTICES, 'one frame under vertex_steps_per_pass'), ['80000 vertices', ...passes], 'vertex_steps_per_pass');
  }, TIMEOUT);
});
