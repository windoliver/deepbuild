import { afterEach, test } from 'vitest';
import { cleanup, TYPED, verdict } from '../permissions/helpers.ts';
import { typedApproval } from './scenarios.ts';

afterEach(cleanup);

test(`${TYPED} an approval typed in the session becomes a saved decision only after one click in the CLI`, { timeout: 20 * 60_000 }, async (ctx) => {
  await verdict(ctx, () => typedApproval());
});
