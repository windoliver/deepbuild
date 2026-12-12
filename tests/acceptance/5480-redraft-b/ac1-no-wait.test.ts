import { describe, it } from 'vitest';
import { promptOf, type Call } from '../1447/hub/helpers.ts';
import { ASK_STEP, PANEL, TIMEOUT, failsNaming, liveRun, message, none, playInApp, show, sleep, type App } from '../5480/helpers.ts';

const ID = '#5480.1fe10cc1';
const PLAYS_OWN_PROMPT = 'A paper boat on wave 5480 at dusk.';
const REACH_MS = 60_000;
const HELD_MS = 2000;
const STEPS_A_SECOND = 60;

const isPlaysOwnAsk = (c: Call): boolean => promptOf(c) === PLAYS_OWN_PROMPT;

async function judgeNoWait(plant?: string): Promise<string[]> {
  let a: App;
  try { a = await playInApp(plant); } catch (e) { return [message(e)]; }
  if (!(await a.l.fixture.until((calls) => calls.some(isPlaysOwnAsk), REACH_MS))) {
    return [`the play's own ask of step ${ASK_STEP}, ${show(PLAYS_OWN_PROMPT)}, didn't reach the model within ${REACH_MS / 1000} s of your Play (${show(a.played)}); the model's calls were ${show(a.l.fixture.calls.map(promptOf))}`];
  }
  const first = await liveRun(a);
  const from = Date.now();
  await sleep(HELD_MS);
  const second = await liveRun(a);
  const held = Date.now() - from;
  if (first.status !== 'done' || second.status !== 'done' || typeof first.steps !== 'number' || typeof second.steps !== 'number') {
    return [`live.run on panel ${PANEL} didn't answer done with a step count while the model held the answer to the play's own ask: ${show(first, 400)} ${show(second, 400)}`];
  }
  const ran = second.steps - first.steps;
  const least = Math.floor((STEPS_A_SECOND * held) / 1000 / 4);
  return ran >= least ? [] : [`the play ran ${ran} steps (${first.steps} to ${second.steps}) in the ${held} ms the model held the answer to its own ask of step ${ASK_STEP}, under ${least}: a step waited on the model`];
}

describe(`${ID} in the app, a live piece's image slot switches from the fallback to the model's picture at the step its answer is recorded, with no step waiting on the model`, () => {
  it(`${ID} once the app play's own ask of step ${ASK_STEP} has reached the model, the play runs on at least a quarter of ${STEPS_A_SECOND} steps a second over the ${HELD_MS / 1000} s the model holds its answer`, async () => {
    none(await judgeNoWait(), 'a live piece played in the app while the model holds its answer');
  }, TIMEOUT);

  it(`${ID} the planted live-app-ask-waits, whose app play moves no further while an answer is pending, fails it with a step waiting on the model`, async () => {
    failsNaming(await judgeNoWait('live-app-ask-waits'), /a step waited on the model$/, 'live-app-ask-waits');
  }, TIMEOUT);
});
