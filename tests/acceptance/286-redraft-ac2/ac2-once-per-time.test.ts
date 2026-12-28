import { describe, expect, it } from 'vitest';
import {
  AC2, CHARACTER, PASSES, TIMEOUT, VERTICES, characterGlb, drawnPasses, failsNaming, none, oncePerTimeFailures, oneFrame, eightPassScene, requireMetal, runGpu, useBin, useDir,
  vertexSteps, writeAsset, writeJson,
} from './helpers.ts';

describe(AC2, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  it(`${AC2} a 10,000-vertex walker drawn in 8 passes in one frame runs its bind-space vertex steps on 10,000 vertices over the frame's dispatches, and vertex_steps_per_pass counts 80,000 and fails, naming each pass`, () => {
    requireMetal();
    const asset = writeAsset(dir(), characterGlb());
    const plain = writeJson(dir(), 'eight-passes', eightPassScene(asset.sha, false));
    const bound = writeJson(dir(), 'eight-passes-bind', eightPassScene(asset.sha, true));

    const [perPass] = runGpu(gpu(), dir(), [oneFrame(plain, asset)], 'preskin_per_pass');
    const drawn = drawnPasses(perPass!, 'preskin_per_pass');
    expect(drawn, `one frame of the scene draws ${CHARACTER} in these 8 passes, ${VERTICES} vertices in each, as counts.skinning names them under preskin_per_pass`).toEqual({ passes: [...PASSES].sort(), vertices: PASSES.length * VERTICES });

    const [program] = runGpu(gpu(), dir(), [oneFrame(bound, asset)]);
    none(oncePerTimeFailures(vertexSteps(program!, 'the program'), drawn.passes, 'the program'), 'the program runs the bind-space vertex steps once per evaluated time');

    const [twin] = runGpu(gpu(), dir(), [oneFrame(bound, asset)], 'vertex_steps_per_pass');
    failsNaming(oncePerTimeFailures(vertexSteps(twin!, 'vertex_steps_per_pass'), drawn.passes, 'vertex_steps_per_pass'), [`ran on ${PASSES.length * VERTICES} vertices`, ...drawn.passes.map((p) => `${p} (${VERTICES})`)], 'vertex_steps_per_pass');
  }, TIMEOUT);
});
