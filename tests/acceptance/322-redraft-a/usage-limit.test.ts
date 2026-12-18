import { afterEach, expect, test } from 'vitest';
import { cleanup, decision, lastPos } from '../322/helpers.ts';
import { AUTH, BOUND, R1, R1_TEXT, TEST_MS, begin, claimAfter, draftOf, heldReply, lockOf, openShop, openedTask } from './world.ts';

afterEach(cleanup);

test('#322.409cdea1 a stop whose last message says "usage limit reached" with no rate-limit record is claimed, judged and sent back', async () => {
  const shop = await openShop({ drafts: [draftOf([R1()])] });
  const s = await begin(shop);
  const task = await openedTask(shop, s);
  await lockOf(shop, task);
  await s.edit(AUTH, BOUND(0), BOUND(1));
  const since = await lastPos(shop.hub);
  const reply = await s.stop('usage limit reached');
  expect(await claimAfter(shop, task, since), 'a stop that says "usage limit reached" must be judged like any stop: it made no claim').toBeDefined();
  const text = heldReply(reply);
  expect(decision(reply), `the stop must be sent back, its requirement unproven: ${text}`).toBe('deny');
  expect(text, 'the send-back must name the unproven requirement').toContain(R1_TEXT);
}, TEST_MS);
