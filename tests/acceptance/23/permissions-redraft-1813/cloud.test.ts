import { afterEach, test } from 'vitest';
import { cleanup, CLOUD, verdict } from '../permissions/helpers.ts';
import { cloudResource } from './scenarios.ts';

afterEach(cleanup);

test(`${CLOUD} a KMS key the plan doesn't name is answered by your standing rule in its account, asked in a new account, and the agent sees why`, { timeout: 20 * 60_000 }, async (ctx) => {
  await verdict(ctx, () => cloudResource());
});
