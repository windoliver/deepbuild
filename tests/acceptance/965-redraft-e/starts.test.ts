import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, stopHub, TASK } from '../965/helpers.ts';
import { expectHeldForTheLoop, expectOnlyJourneyOn, loopTurn, openLoop, requireTypedMidTurn, type Loop } from './loop.ts';

const TAG = 'AC2 #965.5d7d9dbf';
const TEST_MS = 900_000;
const ASK_WITH_PR = `${TASK}, then open a PR for it`;
const TYPED_MID_TURN = 'why does each line round on its own?';

interface Starter { ask: string; inTheSecondTurn(l: Loop): void | Promise<void>; began?(l: Loop): Promise<void>; names: string }

const DEEP_CLAIM: Starter = {
  ask: TASK,
  inTheSecondTurn: (l) => l.s.deepClaim(l.ref),
  names: 'stop 2: the claim deep_claim made in the loop\'s turn starts the journey on that stop\'s snapshot alone',
};
const PR_CREATE: Starter = {
  ask: ASK_WITH_PR,
  inTheSecondTurn: (l) => l.s.prCreate(),
  names: 'stop 2: the claim gh pr create made in the loop\'s turn starts the journey on that stop\'s snapshot alone',
};
const YOUR_WORDS: Starter = {
  ask: TASK,
  inTheSecondTurn: (l) => l.s.queue(TYPED_MID_TURN),
  began: (l) => requireTypedMidTurn(l, TYPED_MID_TURN),
  names: 'stop 2: the message you typed while the loop\'s turn ran starts the journey on that stop\'s snapshot alone',
};

async function startsAtTheSecondStop(starter: Starter, plant?: string): Promise<void> {
  const l = await openLoop(starter.ask, plant);
  try {
    await expectHeldForTheLoop(l, 1, await loopTurn(l, 1));
    const second = await loopTurn(l, 2, () => starter.inTheSecondTurn(l));
    await starter.began?.(l);
    await expectOnlyJourneyOn(l, second, starter.names);
    await expectHeldForTheLoop(l, 3, await loopTurn(l, 3));
  } finally {
    await stopHub(l.hub);
  }
}

async function unmetExpectation(judge: () => Promise<void>): Promise<string> {
  try {
    await judge();
    return 'none: every expectation held';
  } catch (error) {
    if (error instanceof Error && error.name === 'AssertionError') return error.message;
    throw error;
  }
}

afterEach(cleanup, 60_000);

describe(`${TAG} a claim in a loop's turn, or your words in it, starts the journey at that turn's stop`, () => {
  it(`${TAG} the second /loop turn calls deep_claim: its green stop starts the journey on its snapshot, and the third turn's stop holds again (redraft e)`, async () => {
    await startsAtTheSecondStop(DEEP_CLAIM);
  }, TEST_MS);

  it(`${TAG} the second /loop turn runs gh pr create, which the typed ask named: its green stop starts the journey on its snapshot, and the third turn's stop holds again (redraft e)`, async () => {
    await startsAtTheSecondStop(PR_CREATE);
  }, TEST_MS);

  it(`${TAG} you type a message while the second /loop turn runs, with no claim: that turn's stop starts the journey (redraft e)`, async () => {
    await startsAtTheSecondStop(YOUR_WORDS);
  }, TEST_MS);

  it(`${TAG} (wrong program) a runner that holds a claim's stop for the loop fails, naming the claim deep_claim made (redraft e)`, async () => {
    expect(await unmetExpectation(() => startsAtTheSecondStop(DEEP_CLAIM, 'holds-claim-stop-for-loop')), 'the planted runner leaves the journey unrun at the claim\'s stop').toContain(DEEP_CLAIM.names);
  }, TEST_MS);

  it(`${TAG} (wrong program) a runner that holds a claim's stop for the loop fails, naming the claim gh pr create made (redraft e)`, async () => {
    expect(await unmetExpectation(() => startsAtTheSecondStop(PR_CREATE, 'holds-claim-stop-for-loop')), 'the planted runner leaves the journey unrun at the claim\'s stop').toContain(PR_CREATE.names);
  }, TEST_MS);

  it(`${TAG} (wrong program) a runner that counts your words only when they start a turn fails, naming the stop (redraft e)`, async () => {
    expect(await unmetExpectation(() => startsAtTheSecondStop(YOUR_WORDS, 'words-only-at-turn-start')), 'the planted runner leaves the journey unrun at the stop after your words').toContain(YOUR_WORDS.names);
  }, TEST_MS);
});
