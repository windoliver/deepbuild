import { describe, it } from 'vitest';
import { AC, TIMEOUT, frame15AloneAgainstSequence, none, useDir, useGpu } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

describe(`${AC[1]} a frame's guiding tree depends on that frame alone`, () => {
  it(`${AC[1]} frame 15 rendered alone and frame 15 of a 30-frame sequence give one guiding_tree_sha256`, () => {
    none(frame15AloneAgainstSequence(gpu(), dir()), 'frame 15 alone and in sequence');
  }, TIMEOUT);
});
