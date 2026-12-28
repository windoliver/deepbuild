import { expect, it } from 'vitest';
import { crowdedReading, ID, MIN, seenVerdict, unseenConditions, useCleanup, type Reading } from './helpers.ts';

useCleanup();

let real: Promise<Reading> | undefined;
const onTheCrowdedBar = (): Promise<Reading> => (real ??= crowdedReading());

it(`AC1 ${ID.seen} on the notched display, with the bar crowded by another process and no stored position, the launched app's count reads from the screen's pixels at its item's frame inside the areas beside the notch`, async () => {
  const seen = seenVerdict(await onTheCrowdedBar());
  if (seen.verdict === 'BLOCKED' || seen.verdict === 'INCONCLUSIVE') throw Error(`${seen.verdict}: ${seen.why}`);
  expect(seen.verdict, seen.why).toBe('PASS');
}, 40 * MIN);

it(`AC4 ${ID.unseen} the crowded bar's passing reading reads BLOCKED or INCONCLUSIVE once its display has no notch, its screen is locked, Accessibility or Screen Recording is missing, or its item has no frame`, async () => {
  const reading = await onTheCrowdedBar();
  const plain = seenVerdict(reading);
  if (plain.verdict !== 'PASS') throw Error(`INCONCLUSIVE: the real reading the conditions go into doesn't pass (${plain.verdict}: ${plain.why}), so a condition's verdict can't be told from the reading's own`);
  const read = unseenConditions(reading).map(([name, r]) => `${name}: ${seenVerdict(r).verdict}`);
  expect(read.filter((line) => !/: (BLOCKED|INCONCLUSIVE)$/.test(line))).toEqual([]);
}, 40 * MIN);
