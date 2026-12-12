import { expect, it } from 'vitest';
import { ID, MIN, narrowRun, PLANT, useCleanup, type Narrow } from './helpers.ts';

useCleanup();

let plain: Promise<Narrow> | undefined;
const countThenHubStopped = (): Promise<Narrow> => (plain ??= narrowRun(null, true));

it(`AC5 ${ID.narrow} with the hub's record holding two open asks the item draws the count 2 beside its mark, at most three characters, and its accessible name and tooltip read "2 asks need you"`, async () => {
  expect((await countThenHubStopped()).up).toEqual([]);
}, 40 * MIN);

it(`AC5 ${ID.narrow} with the hub stopped the item draws nothing beside its mark, so its title holds no digit, and its accessible name reads "The hub isn't answering"`, async () => {
  const { down } = await countThenHubStopped();
  if (/^(BLOCKED|INCONCLUSIVE):/.test(down[0] ?? '')) throw Error(down[0]);
  expect(down).toEqual([]);
}, 40 * MIN);

it(`AC5 ${ID.narrow} the planted app that draws the sentence as its title (${PLANT.drawsSentence}) fails, naming its width`, async () => {
  expect((await narrowRun(PLANT.drawsSentence, false)).up).toEqual([expect.stringMatching(/^the item draws ".*" \(\d+ characters\) beside its mark, [\d.]+ pt wide$/)]);
}, 40 * MIN);
