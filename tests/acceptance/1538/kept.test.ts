import { expect, it } from 'vitest';
import { ID, keptFailures, MIN, useCleanup } from './helpers.ts';

useCleanup();

it(`AC3 ${ID.kept} an app already holding NSStatusItem Preferred Position Item-0 keeps that value through a launch and a quit, and on the crowded bar opens where a status item holding it opens, its count read from the pixels there`, async () => {
  expect(await keptFailures()).toEqual([]);
}, 30 * MIN);
