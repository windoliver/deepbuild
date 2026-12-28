import { expect, it } from 'vitest';
import {
  CRITERIA, FOUR_MS, MAC17_10, TEST_MS, THREE, expectNoProblems, expectProblemNaming, largestProblems, prebuild, recordOf, stepCeilings,
  type Reading,
} from './helpers.ts';

prebuild();

const meanOf = (host: 'app' | 'web'): number => THREE.reduce((s, r) => s + r[host], 0) / THREE.length;

it(`${CRITERIA.largest} with three readings of 0.25, 0.40 and 0.37 ns per fuel unit in the app, a 4 ms class's ceiling at 60 Hz is 7,500,000, every ceiling divides by the largest reading for its host, and tables that divide by the first reading or by the mean fail naming the reading they used`, () => {
  const three = stepCeilings(recordOf(THREE));
  for (const cls of FOUR_MS) {
    expect(three.table['60']?.[cls]?.['app'], `the ${cls} class's app ceiling at 60 Hz under the readings 0.25, 0.40 and 0.37`).toBe(7_500_000);
  }
  expectNoProblems(largestProblems(three.table, THREE), 'the step ceilings under the three readings, each the formula over the largest reading for its host');

  const first = stepCeilings(recordOf([MAC17_10]));
  expectProblemNaming(largestProblems(first.table, THREE), ['60 Hz work_product app', 'the first', '0.25'], 'a table that divides by the first reading, planted');

  const mean: Reading = { model: MAC17_10.model, app: meanOf('app'), web: meanOf('web') };
  const averaged = stepCeilings(recordOf([mean]));
  expectProblemNaming(largestProblems(averaged.table, THREE), ['60 Hz work_product app', 'mean', '0.34'], 'a table that divides by the readings\' mean, planted');
}, TEST_MS);
