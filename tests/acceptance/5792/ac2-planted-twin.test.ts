import { describe, it } from 'vitest';
import { AC2, TIMEOUT, drawFixture, failsNaming, normalProblems, requireGpu, useBins, useDir } from './helpers.ts';

const bins = useBins(['deep-gpu']);
const dir = useDir();

describe(`${AC2} the hidden face's normal written through the current bias fails the fixture`, () => {
  it(`${AC2} (planted) normal_hidden_face_through_bias puts a hidden face's normal on pixels of the visible face and fails the fixture naming it`, () => {
    requireGpu();
    const problems = normalProblems(drawFixture(bins.bin('deep-gpu'), dir(), 'normal', 'normal_hidden_face_through_bias'));
    failsNaming(problems, ["a hidden face's normal"], 'the planted normal_hidden_face_through_bias');
  }, TIMEOUT);
});
