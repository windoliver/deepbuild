import { afterEach, describe, it } from 'vitest';
import { AC2, cleanup, verdict } from '../1509/helpers.ts';
import { lockfileRuns } from './scenarios.ts';

afterEach(cleanup, 60_000);

describe(`AC2 ${AC2} \`npx vitest\` at the lockfile's version runs with no ask`, () => {
  it(`AC2 ${AC2} \`npx vitest\`, which the lockfile holds at 3.2.4, runs with no ask; \`npx vitest@4.0.0\`, a version it doesn't hold, is held`, async (ctx) => {
    await verdict(ctx, () => lockfileRuns());
  }, 600_000);
});
