import { describe, expect, it } from 'vitest';
import { brief, expectNoProblems, logicDebug, prebuild, type BlockOrder } from '../212/helpers.ts';
import { bakesOf, inWords, titlePrefix, trapProblems, type Run } from './helpers.ts';
import { EDGE, LATER_LOWER_WRITE, TWO, blockAtStepInNode, programOf } from './programs.ts';

prebuild(logicDebug);
const ID = titlePrefix(2);
const TEST_LIMIT_MS = 20 * 60_000;
const RUNS = 100;
const ORDERS: BlockOrder[] = ['ascending', 'descending', { shuffle: 3_976_002 }, { shuffle: 3_976_005 }];
const runs: Run[] = Array.from({ length: RUNS }, (_, i) => ({ verdict: 'worker_buffers', threads: 4, block_order: ORDERS[i % ORDERS.length]! }));

describe(`${ID} when blocks 2 and 5 both write outside their slices on one step on 4 threads, the trap names block 2 every time`, () => {
  it(`${ID} at step ${TWO.step} block 2 burns ${EDGE.burnTurns} turns and then writes block 3's slice at ${TWO.offset}, and block 5 writes the shared byte ${TWO.otherOffset} at once, read in Node's own engine`, () => {
    const two = programOf('edge_two');
    const second = blockAtStepInNode(two, TWO.step, TWO.block).changedOutsideOwn;
    const fifth = blockAtStepInNode(two, TWO.step, TWO.otherBlock).changedOutsideOwn;
    expect([second.includes(TWO.offset), second[0], fifth], 'INVALID unless block 2 changes its neighbour\'s byte and the lower shared byte, and block 5 only its shared byte').toEqual([true, LATER_LOWER_WRITE, [TWO.otherOffset]]);
  }, TEST_LIMIT_MS);

  it(`${ID} 100 consecutive worker_buffers bakes on 4 threads, in ascending, descending and two seeded shuffled block orders, each trap block_write naming block 2 and its first out-of-slice byte ${TWO.offset} at step ${TWO.step}, never block 5`, () => {
    const baked = bakesOf(programOf('edge_two'), runs);
    const problems = baked.flatMap((run, i) => trapProblems(run, TWO).map((p) => `run ${i + 1} of ${RUNS} (${inWords(runs[i]!)}): ${p}`));
    const named = new Set(baked.map((run) => brief(run.traps.map((t) => [t.block, t.offset]))));
    expectNoProblems(problems, `blocks 2 and 5 both stray at step ${TWO.step}; the reports seen: ${[...named].join(' ')}`);
  }, TEST_LIMIT_MS);
});
