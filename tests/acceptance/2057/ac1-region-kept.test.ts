import { describe, it } from 'vitest';
import { AC, TIMEOUT, binOf, failsNaming, markFailures, none, numbersDoc, prebuild, shownIn, useTemp, type Expected } from './helpers.ts';

prebuild();
const temp = useTemp();
const DOC = numbersDoc('region-kept', [{ id: 'n', value: 1234.5, format: { precision: 1, group: 'locale' } }]);
const EXPECTED: Expected[] = [
  { locale: 'el', id: 'n', text: '1.234,5' },
  { locale: 'es-MX', id: 'n', text: '1,234.5' },
];
const MERGE_BASE_SHOWN: Expected[] = [
  { locale: 'el', id: 'n', text: '1,234.5' },
  { locale: 'es-MX', id: 'n', text: '1.234,5' },
];

describe(`${AC[1]} 1234.5 with precision 1 and group locale keeps the tag's region`, () => {
  it(`${AC[1]} a view in el shows 1.234,5 and a view in es-MX shows 1,234.5`, () => {
    const shown = shownIn(binOf(), temp(), DOC, ['el', 'es-MX'], 'AC1 1234.5');
    none(markFailures(shown, EXPECTED), 'AC1 1234.5 in el and es-MX');
  }, TIMEOUT);
  it(`${AC[1]} the merge base's marks, the other way round, fail naming el`, () => {
    const shown = new Map(MERGE_BASE_SHOWN.map((e) => [e.locale, { [e.id]: e.text }]));
    failsNaming(markFailures(shown, EXPECTED), 'el', 'AC1 the merge base\'s strings');
  });
});
