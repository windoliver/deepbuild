import { describe, expect, it } from 'vitest';
import { acceptedText, knownFailuresText, namesOfThreeIn } from './helpers.ts';

const ID = '#4132.a99edc10';

describe(`${ID} neither list names any of the three`, () => {
  it(`${ID} scripts/known-failures.json, with its known-failures/ parts, names none of the three files or statics`, () => {
    expect(namesOfThreeIn(knownFailuresText())).toEqual([]);
  });

  it(`${ID} lint/canvas/accepted.json names none of the three files or statics`, () => {
    expect(namesOfThreeIn(acceptedText())).toEqual([]);
  });
});
