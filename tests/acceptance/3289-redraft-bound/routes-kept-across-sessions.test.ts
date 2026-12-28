import { describe, it } from 'vitest';
import { expectEachFailureAnAssertionNaming, registerRedraftTestsHere } from './helpers.ts';

const REDRAFT = 'tests/acceptance/25-redraft-3289/flags.test.ts';

describe('#3289.1de37162 #3289.24701d6f the redrafted flags test, run unchanged, read by the before lane with only routes-kept-across-sessions laid', async () => {
  await registerRedraftTestsHere(REDRAFT);

  it('#3289.1de37162 with only routes-kept-across-sessions laid, the redrafted flags test still fails at its assertion; without it, it passes', (ctx) => {
    expectEachFailureAnAssertionNaming(ctx, [], 'its own expectation');
  });
});
