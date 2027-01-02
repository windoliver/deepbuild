import { afterEach, expect, it } from 'vitest';
import { cleanup } from '../965/helpers.ts';
import { AC2, ASK_WITH_PR, expectHeld, expectStarted, journeysStartedBy, openLoop, TEST_MS, wakeUpTurn, type Claim } from './session.ts';

afterEach(cleanup, 60_000);

async function claimStartsOnlyItsOwnStop(claim: Claim, ask?: string): Promise<void> {
  const loop = await openLoop(ask === undefined ? {} : { ask });
  await expectHeld(loop, await wakeUpTurn(loop));
  const claimed = await wakeUpTurn(loop, { claim });
  expectStarted(claimed, await journeysStartedBy(loop, claimed));
  await expectHeld(loop, await wakeUpTurn(loop));
}

it(`${AC2}: in a /loop session the green stop of the turn that calls deep_claim starts the journey on its snapshot, and the next stop holds again (redraft f)`, async () => {
  await claimStartsOnlyItsOwnStop('deep_claim');
}, TEST_MS);

it(`${AC2}: in a /loop session whose typed ask also says to open a PR, the green stop of the turn that runs gh pr create starts the journey on its snapshot, and the next stop holds again (redraft f)`, async () => {
  await claimStartsOnlyItsOwnStop('gh pr create', ASK_WITH_PR);
}, TEST_MS);

it(`${AC2}: a message you type while a /loop turn runs, with no claim, makes that turn's green stop start the journey (redraft f)`, async () => {
  const loop = await openLoop();
  await expectHeld(loop, await wakeUpTurn(loop));
  const typed = await wakeUpTurn(loop, { typed: true });
  expectStarted(typed, await journeysStartedBy(loop, typed));
}, TEST_MS);

it(`${AC2}: (wrong program) a runner that holds a claim's stop for the loop fails, naming the claim, while your words still start the journey (redraft f)`, async () => {
  const loop = await openLoop({ plant: 'holds-claim-stop-for-loop' });
  await expectHeld(loop, await wakeUpTurn(loop));
  const claimed = await wakeUpTurn(loop, { claim: 'deep_claim' });
  const journeys = await journeysStartedBy(loop, claimed);
  expect(() => expectStarted(claimed, journeys)).toThrow(/^stop 2, of the turn that ran deep_claim, must start the journey/);
  const typed = await wakeUpTurn(loop, { typed: true });
  expectStarted(typed, await journeysStartedBy(loop, typed));
}, TEST_MS);

it(`${AC2}: (wrong program) a runner that counts your words only when they start a turn fails, naming the stop, while a claim still starts the journey (redraft f)`, async () => {
  const loop = await openLoop({ plant: 'words-only-at-turn-start' });
  await expectHeld(loop, await wakeUpTurn(loop));
  const typed = await wakeUpTurn(loop, { typed: true });
  const journeys = await journeysStartedBy(loop, typed);
  expect(() => expectStarted(typed, journeys)).toThrow(/^stop 2, of the turn you typed a message in, must start the journey/);
  const claimed = await wakeUpTurn(loop, { claim: 'deep_claim' });
  expectStarted(claimed, await journeysStartedBy(loop, claimed));
}, TEST_MS);
