import { describe, test } from 'vitest';
import { AC2, TIMEOUT, corpusFailures, galleryFailures, none } from './helpers.ts';

describe('each shipped logic game keeps its stored hashes', () => {
  test(`${AC2} the gallery still stores each logic game's golden hash as the base stored it`, () => {
    none(galleryFailures(), 'the stored goldens');
  });

  test(`${AC2} each shipped logic game played by the corpus run gives its stored hash`, () => {
    none(corpusFailures(), 'the corpus run against the stored hashes');
  }, TIMEOUT);
});
