import { describe, expect, it } from 'vitest';
import { brief, expectNoProblems, expectProblemsNaming, firstDifferingByte, logicDebug, prebuild } from '../212/helpers.ts';
import { STEER, programOf, steerParallel } from '../212/programs.ts';
import { crowdBakes, ranAsAskedProblems, sameBitsAsProblems } from '../3975/fixture.ts';
import { titlePrefix } from '../3975/helpers.ts';
import { runWholeStepsInNode, withStalePage, type WorkerSees } from './engine.ts';

prebuild(logicDebug);
const ID = titlePrefix(4);
const STEPS = 3;
const RUN_LIMIT_MS = 8 * 60_000;
const TEST_LIMIT_MS = 10 * 60_000;
const SKIPPED_PAGE = 10;
const OUTS = { at: STEER.npos, bytes: 2 * STEER.blocks * STEER.stride };

const wholeSteps = (workerSees?: WorkerSees) => runWholeStepsInNode(programOf('steer'), steerParallel(), 2, OUTS, workerSees);
const stepOneOutsInNode = (workerSees?: WorkerSees): string => Buffer.from(wholeSteps(workerSees).kept).toString('hex');

describe(`${ID} a sync that skips a page step(k) dirtied fails criterion 2's comparison on step 1's hash`, () => {
  it(`${ID} the fixture's step(1) dirties page ${SKIPPED_PAGE}, its highest, and blocks that read that page as step 0 left it write other bytes, read in Node's own engine over whole steps`, () => {
    const [, one] = wholeSteps().pages;
    expect(one!.stepped.length, `INVALID unless step(1), after a whole step 0, writes some page: ${brief(one)}`).toBeGreaterThan(0);
    expect(one!.stepped.at(-1), `INVALID unless page 10 is the highest page the fixture's step(1) writes after a whole step 0: ${brief(one!.stepped)}`).toBe(SKIPPED_PAGE);
    expect(firstDifferingByte(stepOneOutsInNode(), stepOneOutsInNode(withStalePage(SKIPPED_PAGE))), 'INVALID unless a stale page 10 changes step 1\'s out regions').not.toBeNull();
  }, TEST_LIMIT_MS);

  it(`${ID} a planted worker_buffers sync that leaves out the highest page step(k) dirtied (sync_skips_dirty_page) fails the comparison with one_instance, naming step 1's hash`, () => {
    const [one] = crowdBakes({ verdict: 'one_instance' }, [{ threads: 1 }], STEPS, 1, RUN_LIMIT_MS);
    const [skips] = crowdBakes({ verdict: 'worker_buffers', planted: 'sync_skips_dirty_page' }, [{ threads: 4 }], STEPS, 1, RUN_LIMIT_MS);
    expectNoProblems([...ranAsAskedProblems(one!, 'one_instance', { threads: 1 }, STEPS), ...ranAsAskedProblems(skips!, 'worker_buffers', { threads: 4 }, STEPS)], 'both bakes ran the document\'s 8 blocks as asked');
    expectProblemsNaming(sameBitsAsProblems(one!, skips!, STEPS), [', step 1: its step hash is '], 'sync_skips_dirty_page');
  }, TEST_LIMIT_MS);
});
