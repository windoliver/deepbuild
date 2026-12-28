import { afterEach, test } from 'vitest';
import { cleanup, WEEK, verdict } from '../permissions/helpers.ts';
import { weekOfAnswers } from './scenarios.ts';

afterEach(cleanup);

test(`${WEEK} a permission answered from a saved decision is answered for that call or that session only, and the agent's settings files are byte-identical after a week of answers`, { timeout: 20 * 60_000 }, async (ctx) => {
  await verdict(ctx, () => weekOfAnswers());
});
