import { describe, it } from 'vitest';
import { bakedInTheWebPlayer, everyBlockRanProblems, expectNoProblems, logicDebug, prebuild, type Baked, type Host } from '../212/helpers.ts';
import { STEER } from '../212/programs.ts';
import { ITEM, SHUFFLE_SEED, crowd, crowdBakes, ranAsAskedProblems, sameBitsAsProblems } from './fixture.ts';
import { titlePrefix } from './helpers.ts';

prebuild(logicDebug);
const ID = titlePrefix(2);
const STEPS = 600;
const CHECKPOINT_EVERY = 60;
const RUN_LIMIT_MS = 20 * 60_000;
const TEST_LIMIT_MS = 24 * 60_000;

const WORKER_BUFFERS: Host[] = [
  { threads: 1 }, { threads: 2 }, { threads: 4 },
  { threads: 4, block_order: 'descending' }, { threads: 4, block_order: { shuffle: SHUFFLE_SEED } },
];
let reference: Baked | undefined;
const oneInstance = (): Baked => (reference ??= crowdBakes({ verdict: 'one_instance' }, [{ threads: 1 }], STEPS, CHECKPOINT_EVERY, RUN_LIMIT_MS)[0]!);

describe(`${ID} worker_buffers gives one_instance's bits over 600 steps on any threads, in any block order, and in headless Chrome`, () => {
  it(`${ID} worker_buffers on 1, 2 and 4 threads, and on 4 with blocks run descending and in a seeded shuffled order, gives one_instance's step hashes and deep hashes at every step`, () => {
    const one = oneInstance();
    expectNoProblems(ranAsAskedProblems(one, 'one_instance', { threads: 1 }, STEPS), 'one_instance ran the document\'s 8 blocks as asked');
    const runs = crowdBakes({ verdict: 'worker_buffers' }, WORKER_BUFFERS, STEPS, CHECKPOINT_EVERY, RUN_LIMIT_MS);
    expectNoProblems(runs.flatMap((run, i) => ranAsAskedProblems(run, 'worker_buffers', WORKER_BUFFERS[i]!, STEPS)), 'each worker_buffers bake ran the document\'s 8 blocks as asked');
    expectNoProblems(runs.flatMap((run) => sameBitsAsProblems(one, run, STEPS)), 'worker_buffers against one_instance on 1 thread in ascending order');
  }, TEST_LIMIT_MS);

  it(`${ID} the web player in headless Chrome gives one_instance's step hashes and deep hashes at every step`, async () => {
    const one = oneInstance();
    const [web] = await bakedInTheWebPlayer([{ piece: crowd(CHECKPOINT_EVERY), steps: STEPS, what: 'the fixture' }], RUN_LIMIT_MS);
    expectNoProblems(everyBlockRanProblems(web!, ITEM, STEPS, STEER.blocks, 'ascending'), 'the web player ran the document\'s 8 blocks, one after another');
    expectNoProblems(sameBitsAsProblems(one, web!, STEPS), 'the web player against one_instance on 1 thread in ascending order');
  }, TEST_LIMIT_MS);
});
