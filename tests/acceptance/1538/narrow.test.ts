import { expect, it } from 'vitest';
import { ID, MIN, narrowOnPlainBar, PLANT, useCleanup } from './helpers.ts';

useCleanup();

it(`AC5 ${ID.narrow} with two asks open the item draws the count 2 beside its mark, at most three characters, and its accessible name and tooltip read "2 asks need you"`, async () => {
  expect(await narrowOnPlainBar(null, false)).toEqual([]);
}, 30 * MIN);

it(`AC5 ${ID.narrow} with the hub stopped the item draws no digit beside its mark and its accessible name reads "The hub isn't answering"`, async () => {
  expect(await narrowOnPlainBar(null, true)).toEqual([]);
}, 30 * MIN);

it(`AC5 ${ID.narrow} the planted app that draws the sentence as its title (${PLANT.drawsSentence}) fails, naming its width`, async () => {
  expect(await narrowOnPlainBar(PLANT.drawsSentence, false)).toEqual([expect.stringMatching(/^the item draws ".*" \(\d+ characters\) beside its mark, [\d.]+ pt wide$/)]);
}, 30 * MIN);
