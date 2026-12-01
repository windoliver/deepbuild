import { describe, it } from 'vitest';
import { expectEachFailureAnAssertionNaming, registerRedraftTestsHere } from './helpers.ts';

const REDRAFT = 'tests/acceptance/25-redraft-3289/wake.test.ts';

describe('#3289.4d4ebb87 #3289.24701d6f the redrafted wake tests, run unchanged, read by the before lane with waiter-never-wakes laid alone', async () => {
  await registerRedraftTestsHere(REDRAFT);

  it('#3289.4d4ebb87 with waiter-never-wakes laid, every redrafted wake test that fails, fails at its assertion naming the session that never woke within 30 s; without it none fails', (ctx) => {
    expectEachFailureAnAssertionNaming(ctx, [/\bsession [0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/, /\bnever woke within 30 s\b/], 'the session that never woke within 30 s');
  });
});
