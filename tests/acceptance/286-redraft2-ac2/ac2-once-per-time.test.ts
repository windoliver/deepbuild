import { describe, expect, it } from 'vitest';
import { failsNaming, frameOf, framesOf, none, requireMetal, runGpu, skinningRows, useBin, useDir, writeAsset, writeJson, TIMEOUT, type JsonObject } from '../526-redraft-b/helpers.ts';
import { CHARACTER, COUNT_FRAME, VERTICES, characterGlb } from '../526-redraft-b/reference.ts';
import { AC2, EIGHT_PASSES, eightPassCall, eightPassDoc, onceFailures, vertexStepsOnCharacter, verticesOf } from './helpers.ts';

describe(AC2, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();
  const drawnFrame = (planted?: string): JsonObject => {
    const asset = writeAsset(dir(), characterGlb());
    const doc = writeJson(dir(), 'eight-passes', { id: 'eight-passes-286', ...eightPassDoc(asset.sha) });
    const [reply] = runGpu(gpu(), dir(), [eightPassCall(doc, asset)], planted);
    const what = planted ?? 'the program';
    return frameOf(framesOf(reply!, what), COUNT_FRAME, what);
  };

  it(`${AC2} a 10,000-vertex skinned character drawn in eight passes in one frame runs its bind-space operator's vertex steps on 10,000 vertices, once, in the pre-skin`, () => {
    requireMetal();
    none(onceFailures(vertexStepsOnCharacter(drawnFrame(), 'the program')), 'the vertex steps run once per evaluated time');
    const drawing = skinningRows(drawnFrame('preskin_per_pass'), 'preskin_per_pass').filter((r) => r.item === CHARACTER);
    expect(drawing.map((r) => r.pass).sort(), 'the passes that draw the character, as counts.skinning names them under preskin_per_pass').toEqual(EIGHT_PASSES);
  }, TIMEOUT);

  it(`${AC2} the vertex_steps_per_pass twin, which runs the vertex steps in each of the eight passes' vertex stages, counts 80,000 and fails, naming each pass`, () => {
    requireMetal();
    const rows = vertexStepsOnCharacter(drawnFrame('vertex_steps_per_pass'), 'vertex_steps_per_pass');
    expect(rows.map((r) => r.pass).sort(), 'the passes the twin runs the vertex steps in').toEqual(EIGHT_PASSES);
    expect(verticesOf(rows), 'the vertices the twin runs the vertex steps on').toBe(EIGHT_PASSES.length * VERTICES);
    failsNaming(onceFailures(rows), [...EIGHT_PASSES, '80000'], 'vertex_steps_per_pass');
  }, TIMEOUT);
});
