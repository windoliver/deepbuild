import { expect, test } from 'vitest';
import { AC, HOUR, OTHER_PERSON, PERSON, TEST_MS, at, lifecycleNumbersFromStubForge, readingNamed } from './helpers.ts';

test(`${AC.refused} with one pull request's timeline refused by the forge, it adds nothing to time to first review and the number counts 3 of the 4 reviewed, never its 30 min wait from opening`, async () => {
  const { numbers, asked } = await lifecycleNumbersFromStubForge([
    { number: 1, opened: at(1, 9), merged: at(1, 18), reviews: [{ by: PERSON, at: at(1, 10), state: 'APPROVED' }] },
    { number: 2, opened: at(1, 9), merged: at(1, 18), reviews: [{ by: OTHER_PERSON, at: at(1, 11), state: 'APPROVED' }] },
    { number: 3, opened: at(1, 9), merged: at(1, 18), reviews: [{ by: PERSON, at: at(1, 12), state: 'APPROVED' }] },
    { number: 4, opened: at(1, 9), merged: at(1, 18), timelineRefused: true, reviews: [{ by: PERSON, at: at(1, 9, 30), state: 'APPROVED' }] },
  ]);
  const firstReview = readingNamed(numbers, 'firstreview');
  expect({ value: firstReview?.value, n: firstReview?.n }, `time to first review over #1 to #3 alone (1 h, 2 h, 3 h); 1 h over 4 is #4's 30 min from its opening counted; the stub forge was asked ${JSON.stringify(asked.filter((a) => a.includes('/timeline')))} and refused #4's; the readings were ${JSON.stringify(numbers)}`).toEqual({ value: 2 * HOUR, n: 3 });
}, TEST_MS);
