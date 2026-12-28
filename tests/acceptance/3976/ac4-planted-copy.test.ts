import { describe, it } from 'vitest';
import { expectNoProblems, expectProblemsNaming, logicDebug, prebuild } from '../212/helpers.ts';
import { bakesOf, inWords, titlePrefix, trapProblems, type Run } from './helpers.ts';
import { EDGE, OUT3_END, STRAYS, programOf } from './programs.ts';

prebuild(logicDebug);
const ID = titlePrefix(4);
const TEST_LIMIT_MS = 12 * 60_000;
const TWIN = 'block_bounds_skip_memory_copy';
const RUNS: Run[] = [{ verdict: 'worker_buffers', threads: 4, planted: TWIN }, { verdict: 'one_instance', threads: 1, planted: TWIN }];

describe(`${ID} a rewrite that checks scalar stores and skips memory.copy fails criterion 1's bulk-copy test`, () => {
  it(`${ID} under --planted ${TWIN} block 3's scalar store past out[3] still traps block_write at offset ${OUT3_END} in both forms, so the twin checks scalar stores`, () => {
    const runs = bakesOf(programOf('edge_store'), RUNS);
    expectNoProblems(runs.flatMap((run) => trapProblems(run, STRAYS.store)), `${TWIN} on block 3's i32.store at step ${EDGE.strayStep}`);
  }, TEST_LIMIT_MS);

  it(`${ID} under --planted ${TWIN} block 3's bulk memory.copy into out[4] doesn't trap block_write at block 3 and offset ${OUT3_END}, failing criterion 1's bulk-copy test in each form`, () => {
    for (const [run, baked] of bakesOf(programOf('edge_copy'), RUNS).map((b, i) => [RUNS[i]!, b] as const)) {
      expectProblemsNaming(trapProblems(baked, STRAYS.copy), ['edge_copy', `not one block_write naming block ${EDGE.block} and offset ${OUT3_END} at step ${EDGE.strayStep}`], `${TWIN} (${inWords(run)})`);
    }
  }, TEST_LIMIT_MS);
});
