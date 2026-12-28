import { expect, test } from 'vitest';
import { AC, HOUR, PERSON, TEST_MS, at, lifecycleNumbersFromStubForge, readingNamed } from './helpers.ts';

test(`${AC.ready} a pull request opened as a draft at 09:00, made ready at 13:00 the next day and reviewed by a person at 15:00 that day reads 2 h, not the 30 h from its opening`, async () => {
  const { numbers } = await lifecycleNumbersFromStubForge([
    { number: 1, opened: at(1, 9), merged: at(2, 17), timeline: [{ event: 'ready_for_review', at: at(2, 13) }], reviews: [{ by: PERSON, at: at(2, 15), state: 'APPROVED' }] },
  ]);
  const firstReview = readingNamed(numbers, 'firstreview');
  expect(firstReview?.value, `time to first review in ms; 30 h (108000000) counts from the opening; the readings were ${JSON.stringify(numbers)}`).toBe(2 * HOUR);
  expect(firstReview?.n).toBe(1);
}, TEST_MS);

test(`${AC.ready} made a draft again and ready a second time before the review, time to first review reads from the second ready, not the first ready, the opening or a ready after the review`, async () => {
  const { numbers } = await lifecycleNumbersFromStubForge([
    {
      number: 1,
      opened: at(1, 9),
      merged: at(2, 18),
      timeline: [
        { event: 'ready_for_review', at: at(2, 10) },
        { event: 'convert_to_draft', at: at(2, 11) },
        { event: 'ready_for_review', at: at(2, 13) },
        { event: 'convert_to_draft', at: at(2, 15, 30) },
        { event: 'ready_for_review', at: at(2, 16) },
      ],
      reviews: [{ by: PERSON, at: at(2, 15), state: 'APPROVED' }],
    },
  ]);
  const firstReview = readingNamed(numbers, 'firstreview');
  expect(firstReview?.value, `time to first review in ms from the second ready at 13:00; 5 h is the first ready, 30 h the opening; the readings were ${JSON.stringify(numbers)}`).toBe(2 * HOUR);
  expect(firstReview?.n).toBe(1);
}, TEST_MS);
