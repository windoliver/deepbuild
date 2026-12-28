import { expect, test } from 'vitest';
import { AC, BOT, HOUR, OTHER_PERSON, PERSON, TEST_MS, at, lifecycleNumbersFromStubForge, readingNamed, readingsBesideTheThree, type PullSpec } from './helpers.ts';

const FIVE: PullSpec[] = [
  { number: 1, opened: at(1, 9), merged: at(1, 18), reviews: [{ by: PERSON, at: at(1, 11), state: 'CHANGES_REQUESTED' }, { by: PERSON, at: at(1, 16), state: 'APPROVED' }] },
  { number: 2, opened: at(2, 9), merged: at(2, 18), reviews: [{ by: OTHER_PERSON, at: at(2, 11), state: 'APPROVED' }] },
  { number: 3, opened: at(3, 9), merged: at(3, 18), reviews: [{ by: BOT, at: at(3, 9, 5), state: 'CHANGES_REQUESTED' }] },
  { number: 4, opened: at(4, 9), merged: at(4, 9) + 2 * HOUR },
  { number: 5, opened: at(5, 9), merged: at(5, 9) + 3 * HOUR },
];

test(`${AC.firstPass} of five merged pull requests, one with changes requested by a person, one approved by a person, one with changes requested by a bot alone and two with no review, first-pass merges reads 1 of 2, not 3 of 5`, async () => {
  const { numbers } = await lifecycleNumbersFromStubForge(FIVE);
  const firstPass = readingNamed(numbers, 'firstpass');
  expect({ value: firstPass?.value, n: firstPass?.n }, `first-pass merges as a share of those a person reviewed; the readings were ${JSON.stringify(numbers)}`).toEqual({ value: 0.5, n: 2 });
}, TEST_MS);

test(`${AC.firstPass} of the same five, 3 are counted as not reviewed by a person in a reading of their own beside first-pass merges`, async () => {
  const { numbers } = await lifecycleNumbersFromStubForge(FIVE);
  const beside = readingsBesideTheThree(numbers);
  expect(beside.map((n) => n.value), `one reading beside issuetomerge, firstpass and firstreview, counting the pull requests no person reviewed; the readings were ${JSON.stringify(numbers)}`).toEqual([3]);
}, TEST_MS);
