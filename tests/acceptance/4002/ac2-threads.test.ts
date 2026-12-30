import { describe, it } from 'vitest';
import { AC, TIMEOUT, none, oneAgainstEightThreads, useDir, useGpu } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

describe(`${AC[2]} the training pass does not depend on its thread count`, () => {
  it(`${AC[2]} training on 1 thread and on 8 threads gives one guiding_tree_sha256 and one guiding_nodes`, () => {
    none(oneAgainstEightThreads(gpu(), dir()), 'frame 15 on 1 and on 8 training threads');
  }, TIMEOUT);
});
