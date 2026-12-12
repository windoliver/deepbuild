import { expect, it } from 'vitest';
import { countBesideMarkFailures, hubStoppedFailures, ID, MIN, PLANT, useWorlds } from './helpers.ts';

useWorlds();

it(`AC5 ${ID.narrow} with two asks open the item draws the count 2 beside its mark, at most three characters, and its accessible name and tooltip read "2 asks need you"`, async () => {
  expect(await countBesideMarkFailures(null)).toEqual([]);
}, 40 * MIN);

it(`AC5 ${ID.narrow} with the hub stopped the item draws nothing beside its mark, so no digit, and its accessible name reads "The hub isn't answering"`, async () => {
  expect(await hubStoppedFailures()).toEqual([]);
}, 40 * MIN);

it(`AC5 ${ID.narrow} the planted app that draws the sentence as its title (${PLANT.drawsSentence}) fails, naming its width`, async () => {
  expect(await countBesideMarkFailures(PLANT.drawsSentence)).toEqual([expect.stringMatching(/^the item draws ".*" \(\d+ characters\) beside its mark, [\d.]+ pt wide$/)]);
}, 40 * MIN);
