import { afterEach, expect, it } from 'vitest';
import { cleanup, decision, shown } from '../322/helpers.ts';
import { BREAK, change, claimOnce, inShop, startLocked, stopForChecks } from './world.ts';

afterEach(cleanup, 60_000);

it('#322.409cdea1 a stop whose last message says "usage limit reached", with no rate-limit record behind it, is judged like any stop and sent back', async () => {
  await inShop({}, async (shop) => {
    const { s, task } = await startLocked(shop);
    await change(shop, s, BREAK);
    const { ran, said, since } = await stopForChecks(shop, s, 'Stopping here: usage limit reached.');
    expect(decision(ran), `a stop whose work fails its checks is sent back, whatever its last message says of a usage limit: ${shown(ran)}`).toBe('deny');
    expect(said, 'the reply says the claim was sent back').toMatch(/sent (?:this claim )?back/i);
    const claim = await claimOnce(shop, task, since, (c) => c.outcome === 'FAIL');
    expect(claim.outcome, `the stop's claim is judged from its checks: ${claim.text}`).toBe('FAIL');
  });
});
