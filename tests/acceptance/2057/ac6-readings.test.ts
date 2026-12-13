import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, binOf, markFailures, none, numbersDoc, playCall, prebuild, presented, readingsOf, runShow, scenario, show, showCall, textsCall, textsOf,
  useTemp, type Expected, type JsonObject,
} from './helpers.ts';

prebuild();
const temp = useTemp();
const FRAMES = 600;
const DOC = numbersDoc('readings', [{ id: 'n', value: 1234.5, format: { precision: 1, group: 'locale' } }], FRAMES / 60);
const EXPECTED: Expected[] = [
  { locale: 'qaa', id: 'n', text: '1,234.5' },
  { locale: 'ar-EG', id: 'n', text: '1,234.5' },
];
const FALLBACK: JsonObject = { reading: 'format.locale_fallback', asked: 'qaa', shown: 'root' };
const LATIN: JsonObject = { reading: 'format.digits_latin', locale: 'ar-EG' };

function readingFailures(raised: Map<string, JsonObject[]>): string[] {
  const named = (locale: string, name: string): JsonObject[] => (raised.get(locale) ?? []).filter((r) => r['reading'] === name);
  const carries = (r: JsonObject | undefined, want: JsonObject): boolean => r !== undefined && Object.entries(want).every(([k, v]) => r[k] === v);
  const failures: string[] = [];
  const fallback = named('qaa', 'format.locale_fallback');
  if (fallback.length !== 1 || !carries(fallback[0], FALLBACK)) failures.push(`qaa: a ${FRAMES}-frame play raises ${show(fallback)}, not one ${show(FALLBACK)}`);
  const latin = named('ar-EG', 'format.digits_latin');
  if (latin.length !== 1 || !carries(latin[0], LATIN)) failures.push(`ar-EG: a ${FRAMES}-frame play raises ${show(latin)}, not one ${show(LATIN)}`);
  return failures;
}

describe(`${AC[6]} a tag with no data and a locale with other digits`, () => {
  it(`${AC[6]} qaa shows 1,234.5 and raises one format.locale_fallback {asked: qaa, shown: root} over a 600-frame play; ar-EG shows 1,234.5 and raises one format.digits_latin`, () => {
    const r = runShow(binOf(), scenario(temp(), [showCall(DOC), playCall('qaa', FRAMES), textsCall('qaa'), playCall('ar-EG', FRAMES), textsCall('ar-EG')]), 'AC6 qaa and ar-EG');
    presented(r[0]!, 'AC6 the document');
    const shown = new Map([['qaa', textsOf(r[2]!, 'AC6 in qaa')], ['ar-EG', textsOf(r[4]!, 'AC6 in ar-EG')]]);
    none(markFailures(shown, EXPECTED), 'AC6 qaa and ar-EG');
    const raised = new Map([['qaa', readingsOf(r[1]!, 'AC6 the qaa play')], ['ar-EG', readingsOf(r[3]!, 'AC6 the ar-EG play')]]);
    none(readingFailures(raised), 'AC6 the readings');
  }, TIMEOUT);
  it(`${AC[6]} the merge base's plays, which raise neither reading, fail`, () => {
    const failures = readingFailures(new Map([['qaa', []], ['ar-EG', []]]));
    expect(failures.map((f) => f.split(':')[0]), `both readings are missing: ${failures.join('; ')}`).toEqual(['qaa', 'ar-EG']);
  });
});
