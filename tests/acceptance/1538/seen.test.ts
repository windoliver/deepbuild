import { expect, it } from 'vitest';
import { ID, MIN, seenOnCrowd, seenVerdict, useCleanup } from './helpers.ts';

useCleanup();

it(`AC1 ${ID.seen} on the notched display, with the bar crowded by another process and no stored position, the launched app's count reads from the screen's pixels at its item's frame inside the areas beside the notch`, async () => {
  const seen = seenVerdict(await seenOnCrowd());
  if (seen.verdict === 'BLOCKED' || seen.verdict === 'INCONCLUSIVE') throw Error(`${seen.verdict}: ${seen.why}`);
  expect(seen.verdict, seen.why).toBe('PASS');
}, 30 * MIN);
