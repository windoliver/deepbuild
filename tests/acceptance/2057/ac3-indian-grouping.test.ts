import { describe, it } from 'vitest';
import { AC, TIMEOUT, binOf, failsNaming, markFailures, none, numbersDoc, prebuild, shownIn, useTemp, type Expected } from './helpers.ts';

prebuild();
const temp = useTemp();
const DOC = numbersDoc('indian-grouping', [{ id: 'n', value: 1234567.8, format: { precision: 1, group: 'locale' } }]);
const EXPECTED: Expected[] = [
  { locale: 'hi', id: 'n', text: '12,34,567.8' },
  { locale: 'en-IN', id: 'n', text: '12,34,567.8' },
];

describe(`${AC[3]} hi and en-IN group by the locale's group sizes`, () => {
  it(`${AC[3]} hi and en-IN show 1234567.8 as 12,34,567.8`, () => {
    const shown = shownIn(binOf(), temp(), DOC, ['hi', 'en-IN'], 'AC3 1234567.8');
    none(markFailures(shown, EXPECTED), 'AC3 hi and en-IN');
  }, TIMEOUT);
  it(`${AC[3]} a planted formatter that groups by threes shows 1,234,567.8 and fails`, () => {
    const shown = shownIn(binOf(), temp(), DOC, ['hi', 'en-IN'], 'AC3 1234567.8', 'marks_group_by_threes');
    none(markFailures(shown, [{ locale: 'hi', id: 'n', text: '1,234,567.8' }]), 'AC3 the planted formatter shows 1,234,567.8 in hi');
    failsNaming(markFailures(shown, EXPECTED), 'hi', 'AC3 planted marks_group_by_threes');
  }, TIMEOUT);
});
