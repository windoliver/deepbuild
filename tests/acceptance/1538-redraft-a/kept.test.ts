import { expect, it } from 'vitest';
import { ID, keptFailures, MIN, useWorlds } from './helpers.ts';

useWorlds();

it(`AC3 ${ID.kept} an app already holding NSStatusItem Preferred Position Item-0 keeps that value through a launch and a quit and opens where a status item holding it opens, its count read from the pixels there`, async () => {
  expect(await keptFailures()).toEqual([]);
}, 40 * MIN);
