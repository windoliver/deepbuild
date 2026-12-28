import { describe, it } from 'vitest';
import { expectEachFailureAnAssertionNaming, registerRedraftTestsHere } from './helpers.ts';

const REDRAFT = 'tests/acceptance/25-redraft-3289/session-end.test.ts';

describe('#3289.0057f123 #3289.24701d6f the redrafted session-end tests, run unchanged, read by the before lane with waiter-outlives-session laid alone', async () => {
  await registerRedraftTestsHere(REDRAFT);

  it("#3289.0057f123 with waiter-outlives-session laid, every redrafted session-end test that fails, fails at its assertion naming the waiter's pid still running 10 s after its session ended; without it each passes", (ctx) => {
    expectEachFailureAnAssertionNaming(ctx, [/\bwaiter \(pid \d+\)/, /\bstill running 10 s after\b/], "the waiter's pid and that it still ran 10 s after its session ended");
  });
});
