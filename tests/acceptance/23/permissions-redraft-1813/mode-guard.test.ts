import { afterEach, test } from 'vitest';
import { cleanup, MODE_GUARD, verdict } from '../permissions/helpers.ts';
import { modeAndGuard } from './scenarios.ts';

afterEach(cleanup);

test(`${MODE_GUARD} a saved decision never allows a call the session's permission mode (dontAsk, plan) or a guard of yours denies`, { timeout: 20 * 60_000 }, async (ctx) => {
  await verdict(ctx, () => modeAndGuard());
});
