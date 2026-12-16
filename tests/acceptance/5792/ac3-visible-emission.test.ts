import { describe, it } from 'vitest';
import { AC3, TIMEOUT, drawFixture, emissionProblems, failsNaming, none, requireGpu, useBins, useDir } from './helpers.ts';

const bins = useBins(['deep-gpu']);
const dir = useDir();

describe(`${AC3} the emission target holds only the visible face's emission`, () => {
  it(`${AC3} every pixel of the fixture's visible face holds its own emission and none of the hidden faces', at msaa 1 and at the view's MSAA count`, () => {
    requireGpu();
    none(emissionProblems(drawFixture(bins.bin('deep-gpu'), dir(), 'emission')), 'the visible face in the emission target');
  }, TIMEOUT);

  it(`${AC3} (planted) emission_hidden_face_through_bias puts a hidden face's emission on pixels of the visible face and fails naming it`, () => {
    requireGpu();
    const problems = emissionProblems(drawFixture(bins.bin('deep-gpu'), dir(), 'emission', 'emission_hidden_face_through_bias'));
    failsNaming(problems, ["a hidden face's emission"], 'the planted emission_hidden_face_through_bias');
  }, TIMEOUT);
});
