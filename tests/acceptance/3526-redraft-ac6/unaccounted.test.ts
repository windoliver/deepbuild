import { beforeAll, describe, expect, it } from 'vitest';
import { CARDS, ID, MIN, PLANTED_PER_CARD, WITHIN, mb, plantUngaugedTexture, runCards, runSummary, tasteWorld, unaccountedProblems, type World } from './helpers.ts';

let world: World;
beforeAll(() => { world = tasteWorld(); });

describe(`AC6 ${ID} unaccounted after the app run's taste cards`, () => {
  it(`AC6 ${ID}: after ${CARDS} taste cards in one app run, each drawing its own 1 MiB picture, unaccounted with nothing drawn is within 10 MB of its value with nothing drawn at the start, once the app's first frame is on its device`, async () => {
    const run = await runCards(world);
    console.info(`plain run: ${runSummary(run)}`);
    const { problems } = unaccountedProblems(run);
    expect(problems).toEqual([]);
  }, 60 * MIN);

  it(`AC6 ${ID} wrong program: an ungauged texture of ${PLANTED_PER_CARD} B held for each card shown fails, naming how far unaccounted moved`, async () => {
    const run = await runCards(world, plantUngaugedTexture(PLANTED_PER_CARD));
    console.info(`planted run: ${runSummary(run)}`);
    const { problems, moved } = unaccountedProblems(run);
    expect(problems.some((p) => p.startsWith('unaccounted moved ')), `the ungauged textures, ${mb(run.planted)} on the device, aren't caught: ${problems.join(' | ')}`).toBe(true);
    expect(moved!, `unaccounted moved by the planted ${mb(run.planted)} within ${mb(WITHIN)}`).toBeGreaterThanOrEqual(run.planted - WITHIN);
  }, 60 * MIN);
});
