import { expect, test } from 'vitest';
import { AC, BOT_BY_NAME, BOT_BY_TYPE, HOUR, PERSON, TEST_MS, at, lifecycleNumbersFromStubForge, readingNamed } from './helpers.ts';

test(`${AC.bot} a review by an account the forge marks as a bot is left out: opened 09:00, the bot's review 09:05, a person's 15:00, time to first review reads 6 h`, async () => {
  const { numbers } = await lifecycleNumbersFromStubForge([
    { number: 1, opened: at(1, 9), merged: at(1, 17), reviews: [{ by: BOT_BY_TYPE, at: at(1, 9, 5), state: 'COMMENTED' }, { by: PERSON, at: at(1, 15), state: 'APPROVED' }] },
  ]);
  const firstReview = readingNamed(numbers, 'firstreview');
  expect(firstReview?.value, `time to first review in ms; 5 min (300000) is the bot's review counted; the readings were ${JSON.stringify(numbers)}`).toBe(6 * HOUR);
  expect(firstReview?.n).toBe(1);
}, TEST_MS);

test(`${AC.bot} a review by a login ending in [bot] that the forge marks as a user is left out: opened 09:00, its review 09:05, a person's 15:00, time to first review reads 6 h`, async () => {
  const { numbers } = await lifecycleNumbersFromStubForge([
    { number: 1, opened: at(1, 9), merged: at(1, 17), reviews: [{ by: BOT_BY_NAME, at: at(1, 9, 5), state: 'COMMENTED' }, { by: PERSON, at: at(1, 15), state: 'APPROVED' }] },
  ]);
  const firstReview = readingNamed(numbers, 'firstreview');
  expect(firstReview?.value, `time to first review in ms; 5 min (300000) is ${BOT_BY_NAME.login}'s review counted; the readings were ${JSON.stringify(numbers)}`).toBe(6 * HOUR);
  expect(firstReview?.n).toBe(1);
}, TEST_MS);
