import { describe, it } from 'vitest';
import { AC1, ASKING_STEPS, TIMEOUT, failsNaming, lateSteps, openLive, play } from './helpers.ts';

const NAMES_AN_ASKING_STEP = new RegExp(`^step (${ASKING_STEPS.join('|')}) took \\d+\\.\\d+ ms, past one step length`);

describe(`${AC1} a planted service that waits for the answer fails the on-time judge, naming the step`, () => {
  it(`${AC1} the planted live-ask-waits, whose between-step work waits for each ask's answer, fails, naming a step that asked as not on time`, async () => {
    const live = await openLive('live-ask-waits');
    const planted = await play(live, true, 'planted', 900_000);
    failsNaming(lateSteps(planted), NAMES_AN_ASKING_STEP, 'live-ask-waits');
  }, TIMEOUT);
});
