import { afterEach, expect, test } from 'vitest';
import { AC3, PLANT, childWorld, cleanup, failureOf, judgeChildAnswerable } from './helpers.ts';

afterEach(cleanup, 60_000);

test(`${AC3}: a stopped child's ask with its lead still running stays answerable: it stays open past 5 s and your answer counts`, async () => {
  await judgeChildAnswerable(AC3, await childWorld());
}, 900_000);

test(`${AC3}: (wrong program) a planted hub that closes a stopped child's ask as unanswerable though its lead lives (DEEP_HUB_PLANT=${PLANT.child}) fails, naming the ask`, async () => {
  const c = await childWorld(PLANT.child);
  const failure = await failureOf(() => judgeChildAnswerable(AC3, c));
  expect(failure, `${AC3}: the planted hub must fail the judgment: it passed`).not.toBeNull();
  expect(failure, `${AC3}: the planted hub's failure must name the ask ${c.world.ask}`).toContain(c.world.ask);
}, 900_000);
