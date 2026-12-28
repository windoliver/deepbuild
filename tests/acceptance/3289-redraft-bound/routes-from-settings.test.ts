import { describe, it } from 'vitest';
import { expectEachFailureAnAssertionNaming, registerRedraftTestsHere } from './helpers.ts';

const REDRAFT = 'tests/acceptance/25-redraft-3289/flags.test.ts';

describe('#3289.4932b560 #3289.24701d6f the redrafted flags test, run unchanged, read by the before lane with only routes-from-settings laid', async () => {
  await registerRedraftTestsHere(REDRAFT);

  it("#3289.4932b560 with only routes-from-settings laid, the redrafted flags test fails at its assertion naming the ask whose next_prompt delivered outcome, once, by session A's next prompt is missing; without it, it passes", (ctx) => {
    expectEachFailureAnAssertionNaming(ctx, [/\bask:[0-9A-Z]{26}\b/, /\bnext_prompt\b/, /\bdelivered\b/, /\bonce\b/, /\bmissing\b/], "the ask whose next_prompt delivered outcome, once, by session A's next prompt is missing");
  });
});
