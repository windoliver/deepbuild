import { describe, expect, it } from 'vitest';
import { differencesFromReference, featureFiles, REAL, repoTestFiles, shown } from '../4481/helpers.ts';
import { ID } from './helpers.ts';

describe(`${ID} the native lister lists what the base's TypeScript lister lists`, () => {
  it(`${ID} on every Vitest, Jest and node:test file this repo holds, listSource with ' > ', ' ', node and node focused, and focusesTests, give the base lister's {test, file, line, tagged, names}`, async () => {
    const files = repoTestFiles();
    expect(files.length).toBeGreaterThan(1000);
    const differences = await differencesFromReference(REAL, files);
    expect(differences.length, shown(differences)).toBe(0);
  }, 1_800_000);

  it(`${ID} on the feature files (nesting, .only, { only: true }, fit, fdescribe, skip, todo, skipIf, runIf, each, for, tags, @module-tag, node:test marks), listSource and focusesTests give the base lister's listings`, async () => {
    const differences = await differencesFromReference(REAL, featureFiles());
    expect(differences.length, shown(differences)).toBe(0);
  }, 900_000);
});
