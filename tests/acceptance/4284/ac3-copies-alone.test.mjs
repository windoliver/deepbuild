import test from 'node:test';
import { caught } from './planted.mjs';
import { copyProblems, holds, readSpike } from './spike.mjs';

const AC3 = 'AC3 #4284.3d3d5610';

test(`${AC3} in a batch on every core each copy's state hash at every checkpoint equals that copy's stepped alone, and the planted batch whose copies share one buffer differs and fails naming the copy and the step`, () => {
  const { record, problems } = readSpike();
  holds(AC3, problems);
  holds(AC3, copyProblems(record));
});

test('planted for AC3: a copy that differs from itself alone, a batch on one thread, a shared-buffer batch that reads the same as alone, or a failure naming a copy and step that agree is caught', () => {
  caught(copyProblems, ({ record }) => { record.copies.batches[2].batch[7][2] = 'drifted'; }, /the batch of boxes_800: copy 7 at step 180 hashes drifted/);
  caught(copyProblems, ({ record }) => { record.copies.batches[1].threads = 1; }, /the batch of figure_30 runs 1 threads, not every core/);
  caught(copyProblems, ({ record }) => { record.copies.planted.batch = record.copies.planted.alone.map((copy) => [...copy]); }, /reads the same as its copies alone/);
  caught(copyProblems, ({ record }) => { record.copies.planted.failure = 'copy 0 differs at step 60'; }, /names no copy and step whose hashes differ; they differ first at copy 1, step 120/);
});
