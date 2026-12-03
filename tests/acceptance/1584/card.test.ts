import { afterEach, expect, test } from 'vitest';
import { AC1, PLANT, cleanup, expectClosedWithin, failureOf, judgeCard, killAndWatch, permissionWorld, readCard } from './helpers.ts';

afterEach(cleanup, 60_000);

test(`${AC1}: killing the process behind a permission ask turns its card's controls off within 5 s, the card staying up and naming when its session ended`, async () => {
  const w = await permissionWorld();
  const c = await killAndWatch(w);
  expectClosedWithin(AC1, w, c);
  judgeCard(AC1, w, await readCard(w, c));
}, 3_000_000);

test(`${AC1}: (wrong program) a planted card that stays live once its asker is killed (DEEP_HUB_PLANT=${PLANT.card} in the app) fails, naming the ask`, async () => {
  const w = await permissionWorld();
  const c = await killAndWatch(w);
  expectClosedWithin(AC1, w, c);
  const read = await readCard(w, c, PLANT.card);
  const failure = await failureOf(() => judgeCard(AC1, w, read));
  expect(failure, `${AC1}: the planted card that stays live must fail the card's judgment: it passed`).not.toBeNull();
  expect(failure, `${AC1}: the planted card's failure must name the ask ${w.ask}`).toContain(w.ask);
}, 3_000_000);
