import { expect, it } from 'vitest';
import { ID, MIN, seenOnCrowdedBar, seenVerdict, useWorlds } from './helpers.ts';

useWorlds();

it(`AC1 ${ID.seen} on the notched display, with the bar crowded by another process and no stored position, the launched app's count reads from the screen's pixels at its item's frame inside the areas beside the notch`, async () => {
  const seen = seenVerdict((await seenOnCrowdedBar()).reading);
  if (seen.verdict === 'BLOCKED' || seen.verdict === 'INCONCLUSIVE') throw Error(`${seen.verdict}: ${seen.why}`);
  expect(seen.verdict, seen.why).toBe('PASS');
}, 40 * MIN);
