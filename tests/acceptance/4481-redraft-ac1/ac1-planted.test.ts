import { describe, expect, it } from 'vitest';
import { differencesFromReference, featureFiles, PLANTED, REAL, type Difference } from '../4481/helpers.ts';
import { ID } from './helpers.ts';

const keys = (differences: Difference[]): string[] => differences.map((d) => d.key);
const FEATURES = 'tests/acceptance/4481/fixtures/features/';

describe(`${ID} a planted lister that skips nested describe or ignores .only fails`, () => {
  it(`${ID} (planted: skips-nested) the judge that passes the real listSource fails a lister listing only top-level tests, on the nested file in every joiner`, async () => {
    const found = keys(await differencesFromReference(PLANTED['skips-nested'], featureFiles()));
    expect(found).toEqual(expect.arrayContaining([`${FEATURES}nested.test.ts vitest`, `${FEATURES}nested.test.ts jest`, `${FEATURES}nested.test.ts node`]));
    expect(found.filter((k) => k.endsWith(' focuses'))).toEqual([]);
    expect(keys(await differencesFromReference(REAL, featureFiles()))).toEqual([]);
  }, 900_000);

  it(`${ID} (planted: ignores-only) the judge that passes the real listSource and focusesTests fails a lister blind to .only, { only: true }, fit and fdescribe`, async () => {
    const found = keys(await differencesFromReference(PLANTED['ignores-only'], featureFiles()));
    expect(found).toEqual(expect.arrayContaining([
      `${FEATURES}focused.test.ts vitest`, `${FEATURES}focused.test.ts nodeOnly`, `${FEATURES}focused.test.ts focuses`,
      `${FEATURES}jasmine-focus.test.ts vitest`, `${FEATURES}node-test.test.ts nodeOnly`, `${FEATURES}node-test.test.ts focuses`,
    ]));
    expect(found.filter((k) => k.startsWith(`${FEATURES}nested.test.ts`))).toEqual([]);
    expect(keys(await differencesFromReference(REAL, featureFiles()))).toEqual([]);
  }, 900_000);
});
