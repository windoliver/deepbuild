import { afterEach, expect, test } from 'vitest';
import { AC4, PLANT, cleanup, countAfterKill, failureOf, judgeCount, permissionWorld } from './helpers.ts';

afterEach(cleanup, 60_000);

test(`${AC4}: with the asker killed, the count drops within 5 s and no row under Needs you has its controls off`, async () => {
  const w = await permissionWorld();
  judgeCount(AC4, w, await countAfterKill(w));
}, 900_000);

test(`${AC4}: (wrong program) a planted row that stays under Needs you once its asker is killed (DEEP_HUB_PLANT=${PLANT.row}) fails, naming the count`, async () => {
  const w = await permissionWorld(PLANT.row);
  const r = await countAfterKill(w, PLANT.row);
  const failure = await failureOf(() => judgeCount(AC4, w, r));
  expect(failure, `${AC4}: the planted row that stays must fail the judgment: it passed`).not.toBeNull();
  expect(failure, `${AC4}: the planted row's failure must name the count`).toMatch(/the count read \d+ before and \d+/);
}, 900_000);
