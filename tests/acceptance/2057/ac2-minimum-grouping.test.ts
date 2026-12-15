import { describe, it } from 'vitest';
import { AC, TIMEOUT, binOf, failsNaming, markFailures, none, numbersDoc, prebuild, shownIn, useTemp, type Expected } from './helpers.ts';

prebuild();
const temp = useTemp();
const DOC = numbersDoc('minimum-grouping', [
  { id: 'four', value: 1234.5, format: { precision: 1, group: 'locale' } },
  { id: 'five', value: 12345.6, format: { precision: 1, group: 'locale' } },
]);
const EXPECTED: Expected[] = [
  { locale: 'es', id: 'four', text: '1234,5' },
  { locale: 'es', id: 'five', text: '12.345,6' },
  { locale: 'pl', id: 'four', text: '1234,5' },
  { locale: 'pl', id: 'five', text: '12 345,6' },
];

describe(`${AC[2]} es and pl group only from five integer digits`, () => {
  it(`${AC[2]} es and pl show 1234.5 as 1234,5, and 12345.6 as 12.345,6 in es and 12 345,6 with U+00A0 in pl`, () => {
    const shown = shownIn(binOf(), temp(), DOC, ['es', 'pl'], 'AC2 the minimum grouping');
    none(markFailures(shown, EXPECTED), 'AC2 es and pl');
  }, TIMEOUT);
  it(`${AC[2]} a planted formatter that ignores the minimum grouping digits shows 1.234,5 in es and fails`, () => {
    const shown = shownIn(binOf(), temp(), DOC, ['es', 'pl'], 'AC2 the minimum grouping', 'marks_ignore_minimum_grouping');
    none(markFailures(shown, [{ locale: 'es', id: 'four', text: '1.234,5' }]), 'AC2 the planted formatter shows 1.234,5 in es');
    failsNaming(markFailures(shown, EXPECTED), 'es', 'AC2 planted marks_ignore_minimum_grouping');
  }, TIMEOUT);
});
