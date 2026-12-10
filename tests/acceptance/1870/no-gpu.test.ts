import { describe, expect, it } from 'vitest';
import { CLEAN_BOX, ID, MIN, noGpuProblem, PLANT, present, presentWithPixels, renderBack, runShow, scenario, useDir, useShow } from './helpers.ts';

const bin = useShow();
const dir = useDir();

describe(`AC2 ${ID.noGpu} with the GPU planted as absent a 3D render-back answers unsupported_platform, never timeout`, () => {
  it(`AC2 render_back under ${PLANT.noGpu} answers unsupported_platform, not timeout`, () => {
    const [, back] = runShow(bin(), scenario(dir(), [present(CLEAN_BOX), renderBack()], PLANT.noGpu), `render_back, planted ${PLANT.noGpu}`);
    expect(noGpuProblem(back!), 'render_back of rev 1 with no GPU').toBeNull();
  }, 30 * MIN);

  it(`AC2 deep_show asking for pixels under ${PLANT.noGpu} answers not_presented, reason unsupported_platform, not timeout`, () => {
    const [shown] = runShow(bin(), scenario(dir(), [presentWithPixels(CLEAN_BOX)], PLANT.noGpu), `deep_show with pixels, planted ${PLANT.noGpu}`);
    expect(noGpuProblem(shown!), 'deep_show with pixels and no GPU').toBeNull();
  }, 30 * MIN);
});
