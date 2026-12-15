import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, WARM_UP, countFailures, judgeWorst, stillRun, useBins, useDirs, worst } from './helpers.ts';

const bins = useBins(false);
const dir = useDirs();

describe(`${AC[1]} a still board of 10,000 rects reads ui_ms within 1 ms a frame after the first, with ran 0 and allocs 0 as today`, () => {
  it(`${AC[1]} every frame after the first runs no node, and from frame ${WARM_UP} on none allocates, as today`, () => {
    expect(countFailures(stillRun(bins.change(), dir())), 'the still board\'s frames after the first').toEqual([]);
  }, TIMEOUT);

  it(`${AC[1]} the worst ui_ms of the frames after the first is within 1 ms (five runs after a warm-up, each with its load)`, () => {
    const warm = stillRun(bins.change(), dir());
    const w = worst(warm);
    console.log(`warm-up: frame ${w.frame} reads ui_ms ${w.ui_ms.toFixed(3)} ms at load ${warm.load.toFixed(2)} (discarded)`);
    judgeWorst(Array.from({ length: 5 }, () => stillRun(bins.change(), dir())));
  }, TIMEOUT);
});
