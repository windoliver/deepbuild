import { describe, it } from 'vitest';
import { AC, TIMEOUT, failsNaming, frame15AloneAgainstSequence, oneAgainstEightThreads, useDir, useGpu } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

describe(`${AC[4]} the planted builders fail the criteria they break`, () => {
  it(`${AC[4]} planted train_in_completion_order fails criterion 2, naming guiding_tree_sha256`, () => {
    failsNaming(oneAgainstEightThreads(gpu(), dir(), 'train_in_completion_order'), ['guiding_tree_sha256'], 'a builder that trains in worker completion order');
  }, TIMEOUT);

  it(`${AC[4]} planted tree_kept_from_previous_frame fails criterion 1, naming guiding_tree_sha256`, () => {
    failsNaming(frame15AloneAgainstSequence(gpu(), dir(), 'tree_kept_from_previous_frame'), ['guiding_tree_sha256'], 'a builder that keeps frame 14\'s tree into frame 15');
  }, TIMEOUT);
});
