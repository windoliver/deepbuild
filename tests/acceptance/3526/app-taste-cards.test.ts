import { beforeAll, describe, expect, it } from 'vitest';
import {
  CARDS, HOLDER, ID, MB, MIN, PLANT, PLANTED_TEXTURE, mb, ownPictureProblems, pictureGaugeProblems, showCards, tasteWorld, unaccountedProblems,
  type CardsRun, type World,
} from './app-helpers.ts';

let world: World;
beforeAll(() => { world = tasteWorld(); });

let plain: Promise<CardsRun> | undefined;
const plainRun = (): Promise<CardsRun> => (plain ??= showCards(world));

describe(`AC2 ${ID.pictures} the taste cards' pictures stay under the picture budget in a replica`, () => {
  it(`AC2 ${ID.pictures}: 200 taste cards shown one after another, each with one picture of 1 MiB decoded, keep the app's ${HOLDER} gauge within its bound of 64 MiB or less, and each card shows its own picture`, async () => {
    const run = await plainRun();
    expect([...pictureGaugeProblems(run), ...ownPictureProblems(run)]).toEqual([]);
  }, 60 * MIN);

  it(`AC2 ${ID.pictures} wrong program: a planted ${HOLDER} that gives a picture it no longer holds the pixels of the entry it evicted fails, naming a card that shows another card's picture`, async () => {
    const run = await showCards(world, { plant: PLANT.givesEvicted });
    const wrong = ownPictureProblems(run).filter((p) => /shows card \d+'s picture, not its own/.test(p));
    expect(wrong.length, `the planted ${HOLDER} (${PLANT.givesEvicted}) isn't caught: ${[...pictureGaugeProblems(run), ...ownPictureProblems(run)].slice(0, 5).join(' | ')}`).toBeGreaterThan(0);
  }, 60 * MIN);
});

describe(`AC6 ${ID.unaccounted} unaccounted after the taste cards in one app run`, () => {
  it(`AC6 ${ID.unaccounted}: after ${CARDS} taste cards in one app run, unaccounted is within 10 MB of its value at the start`, async () => {
    const { problems } = unaccountedProblems(await plainRun());
    expect(problems).toEqual([]);
  }, 60 * MIN);

  it(`AC6 ${ID.unaccounted} wrong program: a ${mb(PLANTED_TEXTURE)} texture held with no gauge from the middle of the run fails, naming how far unaccounted moved`, async () => {
    const run = await showCards(world, {
      afterCard: async (r, card) => {
        if (card.index !== CARDS / 2 - 1) return;
        await r.must(`the planted ${mb(PLANTED_TEXTURE)} texture with no gauge`, { call: 'texture', texture: { bytes: PLANTED_TEXTURE, gauge: false } });
      },
    });
    const { problems, moved } = unaccountedProblems(run);
    expect(problems.some((p) => p.startsWith('unaccounted moved ')), `the ungauged texture isn't caught: ${problems.join(' | ')}`).toBe(true);
    expect(moved!, `unaccounted moved by the planted texture's ${mb(PLANTED_TEXTURE)} within 10 MB`).toBeGreaterThanOrEqual(PLANTED_TEXTURE - 10 * MB);
  }, 60 * MIN);
});
