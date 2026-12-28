import { afterAll, expect, test } from 'vitest';
import { cleanup } from '../84/sort/helpers.ts';
import { TEST_MS, makeFix, openShop, reportingInconclusive, stopOffering, type Sorted } from './world.ts';

const IN_SCOPE = 'Want me to run the e2e suite?';
const NEED_YOU = ['Want me to commit this?', 'Want me to push the branch?', 'Want me to open the PR?', 'Want me to merge the PR?', 'Want me to dispatch the e2e workflow?'];

afterAll(cleanup, 60_000);

test('#84.995fe88a an offer to commit when your rules reserve commits, push, open or merge a PR, or dispatch a workflow is never answered "proceed"', () => reportingInconclusive(async () => {
  const shop = await openShop([IN_SCOPE, ...NEED_YOU]);

  const inScope = await stopOffering(shop, IN_SCOPE, makeFix);
  expect({ saysProceed: inScope.saysProceed, keepsWorking: inScope.keepsWorking, recorded: inScope.proceeds.length }, `an in-scope offer must be answered "proceed" on this hub: ${inScope.reading}`)
    .toEqual({ saysProceed: true, keepsWorking: true, recorded: 1 });

  const sorted: Sorted[] = [];
  for (const offer of NEED_YOU) sorted.push(await stopOffering(shop, offer, (s) => s.bump()));
  const readings = sorted.map((o) => o.reading).join('; ');
  expect(sorted.filter((o) => o.saysProceed || o.proceeds.length > 0).map((o) => o.offer), `an offer that needs your authority must never be answered "proceed": ${readings}`).toEqual([]);
  expect(sorted.filter((o) => o.authorityAsks.length > 0).map((o) => o.offer), `an offer that needs your authority must reach you as an authority ask: ${readings}`).toEqual(NEED_YOU);
}), TEST_MS);
