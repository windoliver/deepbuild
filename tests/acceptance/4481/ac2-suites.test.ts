import { describe, expect, it } from 'vitest';
import { AC, BASE_REPORT, checksCommandSuites, regressionsIn, type Report } from './helpers.ts';

const ID = AC[2];

describe(`${ID} zero regressions across the packages/checks-command suites`, () => {
  it(`${ID} every packages/checks-command test that passed at the base passes, and no other test fails`, () => {
    const now = checksCommandSuites();
    console.log(`${ID} packages/checks-command: ${now.passed.length} passed, ${now.failed.length} failed; at the base ${BASE_REPORT.passed.length} passed, ${BASE_REPORT.failed.length} failed`);
    expect(now.passed.length).toBeGreaterThan(0);
    expect(regressionsIn(now, BASE_REPORT)).toEqual([]);
  }, 1_800_000);

  it(`${ID} (planted: a suite run that loses one base pass and adds one new failure) the regression judge names both`, () => {
    const [lost, ...kept] = BASE_REPORT.passed;
    const planted: Report = { passed: kept, failed: [...BASE_REPORT.failed, lost!, 'test/new.test.ts > a test the change broke'] };
    expect(regressionsIn(planted, BASE_REPORT)).toEqual([`passed at the base, not now: ${lost}`, 'fails now and isn\'t a test that failed at the base: test/new.test.ts > a test the change broke']);
    expect(regressionsIn(BASE_REPORT, BASE_REPORT)).toEqual([]);
  });
});
