import { describe, expect, it } from 'vitest';
import { CONTROL, DOC, TIMEOUT, errorsOf, padDoc, presented, show, showAll, useShow, type JsonObject } from './helpers.ts';

const ID = 'AC5 #2300.9a94a66f';
const showBin = useShow();

const FIRST = '0123456789';
const SIXTEEN = 'ABCDEFGHIJKLMNOP';
const SEVENTEEN = `${SIXTEEN}Q`;
const graphemes = (s: string): number => [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(s)].length;

const namesControl = (i: JsonObject): boolean =>
  (Array.isArray(i['ids']) && i['ids'].includes(CONTROL)) || String(i['path'] ?? '').includes(`controls/${CONTROL}`);
const namesRow = (i: JsonObject): boolean =>
  /(^|\/)rows\/1(\/|$)/.test(String(i['path'] ?? '')) || JSON.stringify([i['actual'] ?? null, i['what'] ?? null, i['path'] ?? null]).includes(SEVENTEEN);

describe(`${ID} a pad's rows hold at most 16 graphemes at check`, () => {
  it(`${ID} a pad with a 17-grapheme row is refused at check, naming the control and the row, while the same pad with that row at 16 graphemes is taken`, () => {
    expect([graphemes(FIRST), graphemes(SIXTEEN), graphemes(SEVENTEEN)], 'the fixture rows hold 10, 16 and 17 graphemes').toEqual([10, 16, 17]);
    const [bare, atCap, over] = showAll(showBin(), [
      { doc: DOC(1), document: padDoc('pad-none', null) },
      { doc: DOC(2), document: padDoc('pad-sixteen', [FIRST, SIXTEEN]) },
      { doc: DOC(3), document: padDoc('pad-seventeen', [FIRST, SEVENTEEN]) },
    ], `${ID} the three documents`);
    presented(bare!, `the text control ${CONTROL} with no pad`);
    presented(atCap!, `the text control ${CONTROL} with pad rows ${show([FIRST, SIXTEEN])}, its longest row at the cap of 16 graphemes`);
    const errors = errorsOf(over!);
    expect(over!['outcome'], `the text control ${CONTROL} with pad rows ${show([FIRST, SEVENTEEN])} is refused at check: ${show(over)}`).not.toBe('presented');
    expect(errors.length, `the refusal of the 17-grapheme row carries an error: ${show(over!['issues'] ?? over)}`).toBeGreaterThan(0);
    const naming = errors.filter((i) => namesControl(i) && namesRow(i));
    expect(naming, `an error names the control ${CONTROL} and the row ${SEVENTEEN} (rows/1): ${show(errors)}`).not.toEqual([]);
  }, TIMEOUT);
});
