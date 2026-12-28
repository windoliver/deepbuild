import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runCommandCheck } from '../../../packages/checks-command/src/index.ts';
import { BOUND_MS, DEADLINE_MS, FOUR, check, deadlineToStop, fourProcessProject, inconclusive, offReference, oneMinuteLoad, openWorld, readingOf, readingProblems, timed, titlePrefix, type World } from './helpers.ts';

const ID = titlePrefix(6);
const BASE_DEADLINE_TO_STOP_MS = 500;
const MOST_GROWTH_MS = 1_000;
let world: World;
beforeAll(async () => { world = await openWorld(); });
afterAll(async () => { await world?.close(); });

describe(`${ID} budgets on the reference Mac: one reading, and the deadline-to-stop time`, () => {
  it(`${ID} reading a run of 4 processes takes at most ${BOUND_MS} ms, and the deadline-to-stop time grows by at most ${MOST_GROWTH_MS} ms over the merge base's ${BASE_DEADLINE_TO_STOP_MS} ms; one reading, INCONCLUSIVE off the reference Mac or under load`, async () => {
    const { host, marks } = timed(world.host);
    const start = oneMinuteLoad();
    const r = await runCommandCheck(check(host, fourProcessProject(), FOUR));
    const end = oneMinuteLoad();
    expect(r.outcome).toBe('overran');
    expect(readingProblems(r), 'the run keeps a reading by its hash').toEqual([]);
    const took = readingOf(r)!.ms;
    const toStop = deadlineToStop(marks, DEADLINE_MS);
    const reading = `the reading took ${took} ms; deadline to stop ${toStop} ms against the base's ${BASE_DEADLINE_TO_STOP_MS} ms; load ${start.toFixed(1)} then ${end.toFixed(1)}`;
    const off = await offReference([start, end]);
    if (off.length) inconclusive(`a reading, not a budget result: ${reading}; ${off.join('; ')}`);
    expect(took, reading).toBeLessThanOrEqual(BOUND_MS);
    expect(toStop - BASE_DEADLINE_TO_STOP_MS, reading).toBeLessThanOrEqual(MOST_GROWTH_MS);
  }, 180_000);
});
