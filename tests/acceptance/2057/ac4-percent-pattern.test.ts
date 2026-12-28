import { describe, it } from 'vitest';
import { AC, TIMEOUT, binOf, failsNaming, markFailures, none, numbersDoc, prebuild, shownIn, useTemp, type Expected } from './helpers.ts';

prebuild();
const temp = useTemp();
const DOC = numbersDoc('percent-pattern', [{ id: 'p', value: 0.25, format: { notation: 'percent', precision: 0 } }]);
const LOCALES = ['en', 'de', 'tr'];
const EXPECTED: Expected[] = [
  { locale: 'en', id: 'p', text: '25%' },
  { locale: 'de', id: 'p', text: '25 %' },
  { locale: 'tr', id: 'p', text: '%25' },
];

describe(`${AC[4]} notation percent follows the locale's pattern`, () => {
  it(`${AC[4]} 0.25 shows 25% in en, 25 % with U+00A0 in de and %25 in tr`, () => {
    const shown = shownIn(binOf(), temp(), DOC, LOCALES, 'AC4 0.25 as a percent');
    none(markFailures(shown, EXPECTED), 'AC4 en, de and tr');
  }, TIMEOUT);
  it(`${AC[4]} the merge base's 25% in all three fails naming de`, () => {
    const shown = new Map(LOCALES.map((l) => [l, { p: '25%' }]));
    failsNaming(markFailures(shown, EXPECTED), 'de', 'AC4 the merge base\'s strings');
  });
});
