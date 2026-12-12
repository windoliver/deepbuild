import { describe, it } from 'vitest';
import { promptOf, type Call } from '../1447/hub/helpers.ts';
import { ASK_STEP, PANEL, TIMEOUT, failsNaming, liveRun, message, none, playInApp, show, sleep, type App } from '../5480/helpers.ts';

const ID = '#5480.1fe10cc1';
const PLANT = 'live-app-ask-waits';
const PLAYS_ASK = 'A paper boat on wave 5480 at dusk.';
const REACH_MS = 60_000;
const HELD_MS = 2000;
const STEPS_A_SECOND = 60;

const playsAsk = (calls: readonly Call[]): Call | undefined => calls.find((c) => promptOf(c) === PLAYS_ASK);
const stepCount = (r: { steps?: unknown }): number | undefined => (typeof r.steps === 'number' && Number.isFinite(r.steps) ? r.steps : undefined);

async function judgeNoWait(plant?: string): Promise<string[]> {
  let a: App;
  try { a = await playInApp(plant); } catch (e) { return [message(e)]; }
  if (!(await a.l.fixture.until((calls) => playsAsk(calls) !== undefined, REACH_MS))) {
    return [`the play's own ask "${PLAYS_ASK}" of step ${ASK_STEP} didn't reach the model within ${REACH_MS} ms of your Play (${show(a.played)}); the model was asked only ${show(a.l.fixture.calls.map(promptOf))}`];
  }
  const asked = playsAsk(a.l.fixture.calls)!;
  const first = await liveRun(a);
  const from = Date.now();
  await sleep(HELD_MS);
  const second = await liveRun(a);
  const held = Date.now() - from;
  if (asked.end !== 0) return [`the model's call for the play's own ask ended (status ${asked.status}) within the ${held} ms hold, so the model held nothing`];
  const [was, now] = [stepCount(first), stepCount(second)];
  if (was === undefined || now === undefined) return [`live.run on panel ${PANEL} gave no step count while the model held the play's own ask: ${show(first, 400)} ${show(second, 400)}`];
  const least = Math.floor((STEPS_A_SECOND * held) / 1000 / 4);
  return now - was >= least ? [] : [`the play ran ${now - was} steps (${was} to ${now}) in the ${held} ms the model held its own ask "${PLAYS_ASK}", under ${least}: a step waited on the model`];
}

describe(`${ID} in the app, while the model holds the answer to the play's own ask, the play runs on with no step waiting on the model`, () => {
  it(`${ID} a live piece shown with deep show and played from the app runs on at least a quarter of ${STEPS_A_SECOND} steps a second over a ${HELD_MS} ms hold that starts once its own ask of step ${ASK_STEP} has reached the model`, async () => {
    none(await judgeNoWait(), 'a live piece played in the app while the model holds its ask');
  }, TIMEOUT);

  it(`${ID} the planted ${PLANT}, whose app play moves no further while an answer is pending, fails it with a step waiting on the model`, async () => {
    failsNaming(await judgeNoWait(PLANT), /a step waited on the model$/, PLANT);
  }, TIMEOUT);
});
