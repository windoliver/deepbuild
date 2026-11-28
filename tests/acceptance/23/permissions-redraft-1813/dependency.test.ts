import { afterEach, test } from 'vitest';
import { cleanup, DEPENDENCY, verdict } from '../permissions/helpers.ts';
import { newDependency } from './scenarios.ts';

afterEach(cleanup);

test(`${DEPENDENCY} npm install of a package the plan doesn't name is answered by your standing rule, and the agent sees the reason`, { timeout: 20 * 60_000 }, async (ctx) => {
  await verdict(ctx, () => newDependency());
});
