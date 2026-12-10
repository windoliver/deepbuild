import { describe, expect, it } from 'vitest';
import { CLEAN_BOX, ID, MIN, PLANT, present, presentWithPixels, raisedProblem, renderBack, requireMac, runShow, scenario, useDir, useShow } from './helpers.ts';

const bin = useShow();
const dir = useDir();

describe(`AC4 ${ID.raised} a render-back whose renderer raised one validation error answers not_presented with an issue naming validation`, () => {
  it(`AC4 render_back under ${PLANT.raisesValidation} answers not_presented with an issue naming validation`, () => {
    requireMac();
    const [, back] = runShow(bin(), scenario(dir(), [present(CLEAN_BOX), renderBack()], PLANT.raisesValidation), `render_back, planted ${PLANT.raisesValidation}`);
    expect(raisedProblem(back!), 'render_back of rev 1 drawn by a renderer that raised a validation error').toBeNull();
  }, 30 * MIN);

  it(`AC4 deep_show asking for pixels under ${PLANT.raisesValidation} answers not_presented with an issue naming validation`, () => {
    requireMac();
    const [shown] = runShow(bin(), scenario(dir(), [presentWithPixels(CLEAN_BOX)], PLANT.raisesValidation), `deep_show with pixels, planted ${PLANT.raisesValidation}`);
    expect(raisedProblem(shown!), 'deep_show with pixels drawn by a renderer that raised a validation error').toBeNull();
  }, 30 * MIN);
});
