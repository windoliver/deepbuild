import { describe, it } from 'vitest';
import { AC5, expectRaisesNothing, expectSameAsBase, renderBack, runShow, showWithPixels, showWithoutPixels, snapshotOf, useEvidence, useShow } from './helpers.ts';

const show = useShow();
const evidence = useEvidence();

describe(`${AC5} a clean 3D render-back raises nothing and is presented as on the merge base`, () => {
  it(`${AC5} render_back of a lit one-box 3D document raises nothing and is presented with the merge base's pixel hash`, () => {
    const [, back] = runShow(show(), evidence(), [showWithoutPixels(), renderBack()], 'deep_show, then render_back of rev 1');
    expectRaisesNothing(back!, 'render_back of rev 1');
    expectSameAsBase('render_back', snapshotOf(evidence(), back!, 'render_back of rev 1'), 'render_back of rev 1');
  }, 1_500_000);

  it(`${AC5} deep_show asking for pixels of a lit one-box 3D document raises nothing and is presented with the merge base's pixel hash`, () => {
    const [reply] = runShow(show(), evidence(), [showWithPixels()], 'deep_show with pixels');
    expectRaisesNothing(reply!, 'deep_show with pixels');
    expectSameAsBase('deep_show', snapshotOf(evidence(), reply!, 'deep_show with pixels'), 'deep_show with pixels');
  }, 1_500_000);
});
