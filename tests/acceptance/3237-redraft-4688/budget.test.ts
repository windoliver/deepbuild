import { describe, expect, it } from 'vitest';
import { buildChange, judged, mergeBase, mergeBaseTree, REPO, Rounds, shop, skipUnlessFit, timedRuns, type Round } from './helpers.ts';

const ID = '#3237.fa012bec';
const KEYS_LIMIT = 2;
const FAST_LIMIT = 1.05;
const PAIRS = 3;
const STEPS = { open: 'reached', pay: 'reached', confirmed: 'reached' };
// deadline: the checkout's builds, then a warm-up and five rounds of the fixture journey and its keys run
const KEYS_TEST_MS = 480_000;
// deadline: the merge base's export, install and builds, then a warm-up and five runs of three alternated journey pairs
const FAST_TEST_MS = 660_000;

function journeyPassed(r: Round, side: string): number {
  expect(r.error, `the ${side}'s fixture journey passes by pointer`).toBe('');
  expect(r.ok, `the ${side}'s fixture journey passes by pointer`).toBe(true);
  expect(r.journeyMs, `the ${side}'s journey round reports its time`).not.toBeNull();
  return r.journeyMs!;
}

function keysRead(r: Round): number {
  expect(r.error, 'the checkout records a keys run of its passed fixture journey').toBe('');
  const journeyMs = journeyPassed(r, 'checkout');
  expect(r.keysMs, 'the keys run reports its time').not.toBeNull();
  expect(Object.fromEntries(r.steps.map((s) => [s.id, s.state])), 'the keys reading of the shop whose Pay is a button reads every step reached').toEqual(STEPS);
  return r.keysMs! / journeyMs;
}

describe(`${ID} budgets on the reference Mac in the local preflight, compared with the merge base: the fast lane's time is unchanged, and the keys run takes under twice the journey's own time`, () => {
  it(`${ID} the keys run of the fixture journey takes under twice the journey's own time, every step reached by keys`, async (ctx) => {
    buildChange();
    const runner = await Rounds.start('checkout', REPO, shop('keys'), 'keys');
    try {
      keysRead(await runner.round());
      await skipUnlessFit(ctx, 'the keys run against the journey');
      const t = await timedRuns(async () => keysRead(await runner.round()));
      await judged(ctx, "the keys run's time over the journey's own, each round's two walls", KEYS_LIMIT, t);
    } finally {
      await runner.close();
    }
  }, KEYS_TEST_MS);

  it(`${ID} the fast lane's time is unchanged: the fixture journey alone takes within 5% of the merge base's, alternated pair by pair`, async (ctx) => {
    await skipUnlessFit(ctx, "the journey against the merge base's");
    const base = mergeBaseTree(mergeBase());
    buildChange();
    const change = await Rounds.start('checkout', REPO, shop('change'), 'journey');
    const then = await Rounds.start('merge base', base, shop('base'), 'journey');
    try {
      journeyPassed(await change.round(), 'checkout');
      journeyPassed(await then.round(), 'merge base');
      let order = 0;
      const t = await timedRuns(async () => {
        let mine = 0;
        let theirs = 0;
        for (let p = 0; p < PAIRS; p++) {
          order += 1;
          if (order % 2) {
            mine += journeyPassed(await change.round(), 'checkout');
            theirs += journeyPassed(await then.round(), 'merge base');
          } else {
            theirs += journeyPassed(await then.round(), 'merge base');
            mine += journeyPassed(await change.round(), 'checkout');
          }
        }
        return mine / theirs;
      });
      await judged(ctx, "the journey's time over the merge base's, three alternated pairs a run", FAST_LIMIT, t);
    } finally {
      await change.close();
      await then.close();
    }
  }, FAST_TEST_MS);
});
