import { describe, it } from 'vitest';
import { AC, TIMEOUT, binOf, failsNaming, markFailures, none, numbersDoc, prebuild, shownIn, useTemp, type Expected } from './helpers.ts';

prebuild();
const temp = useTemp();
const DOC = numbersDoc('group-marks', [{ id: 'n', value: 12345.6, format: { precision: 1, group: 'locale' } }]);
const NO_BREAK = ['nb', 'sv', 'fi', 'cs', 'ru'];
const LOCALES = [...NO_BREAK, 'fr'];
const EXPECTED: Expected[] = [
  ...NO_BREAK.map((locale) => ({ locale, id: 'n', text: '12 345,6' })),
  { locale: 'fr', id: 'n', text: '12 345,6' },
];

describe(`${AC[5]} the group mark by locale, compared by code point`, () => {
  it(`${AC[5]} nb, sv, fi, cs and ru show 12345.6 with U+00A0 as the group mark and fr with U+202F`, () => {
    const shown = shownIn(binOf(), temp(), DOC, LOCALES, 'AC5 12345.6');
    none(markFailures(shown, EXPECTED), 'AC5 the six locales');
  }, TIMEOUT);
  it(`${AC[5]} the merge base's U+202F in all six fails naming nb`, () => {
    const shown = new Map(LOCALES.map((l) => [l, { n: '12 345,6' }]));
    failsNaming(markFailures(shown, EXPECTED), 'nb', 'AC5 the merge base\'s strings');
  });
});
