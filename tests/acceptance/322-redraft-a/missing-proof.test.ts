import { afterEach, expect, test } from 'vitest';
import { cleanup, decision } from '../322/helpers.ts';
import { AUTH, BOUND, R1, R1_CHECK, R1_TEST_NAME, R1_TEXT, R2, R2_TEXT, TEST_MS, begin, draftOf, heldReply, lockOf, openShop, openedTask, stopNow } from './world.ts';

afterEach(cleanup);

test('#322.867415e9 the send-back names the unproven requirement, its check and its failing case, and not the requirement that is proven', async () => {
  const shop = await openShop({ drafts: [draftOf([R1(), R2()])] });
  const s = await begin(shop);
  const task = await openedTask(shop, s);
  await lockOf(shop, task);
  await s.edit(AUTH, BOUND(0), BOUND(1));
  const { reply } = await stopNow(shop, s, task);
  const text = heldReply(reply);
  expect(decision(reply), `a claim with a requirement unproven must be sent back: ${text}`).toBe('deny');
  for (const [what, named] of [['requirement', 'R1'], ["requirement's text", R1_TEXT], ['check', R1_CHECK], ['failing case', R1_TEST_NAME]] as const) {
    expect(text, `the message to the agent must name the missing proof's ${what}`).toContain(named);
  }
  expect(text, 'the message to the agent must not name a proven requirement as missing').not.toContain(R2_TEXT);
}, TEST_MS);
