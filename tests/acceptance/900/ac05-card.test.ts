import { describe, expect, it } from 'vitest';
import { PERIODS, PLACES, SECOND_RESULT, cardKeysOfRow, findDoc, keyNamed, rowNamed } from './fixtures.ts';
import { AC, DOC, MS, TIMEOUT, Script, binOf, pickEntriesOf, prebuild, presented, rowsOf, runShow, scenario, typeChangAndPickSecond, useTemp } from './helpers.ts';

prebuild();
const temp = useTemp();

describe(`${AC[5]} a card set matched exactly by the pick lists one place's rows`, () => {
  it(`${AC[5]} over ${PLACES.length} places × ${PERIODS.length} periods, the card shows ${SECOND_RESULT}'s ${PERIODS.length} rows and no other`, () => {
    const s = new Script();
    const shown = s.present(DOC(5), findDoc('card'));
    const p = typeChangAndPickSecond(s);
    const at = s.eval(DOC(5), s.now + 100 * MS, { rows: { card: ['place'] } });
    const r = runShow(binOf(), scenario(temp(), [DOC(5)], s.calls), 'AC5 the card after the pick');
    presented(r[shown]!, 'AC5 the card fixture');
    expect(pickEntriesOf(r, p, 'AC5').map((e) => e['value']), `AC5 the click picks ${SECOND_RESULT}`).toEqual([{ set: 0, key: [keyNamed(SECOND_RESULT), 0] }]);
    const rows = rowsOf(r[at]!, 'card', 'AC5 the card after the pick');
    expect(rows.map((row) => [row.key, row.values['place']]).sort(), `AC5 the card draws exactly ${SECOND_RESULT}'s ${PERIODS.length} rows`)
      .toEqual(cardKeysOfRow(rowNamed(SECOND_RESULT)).map((k) => [k, keyNamed(SECOND_RESULT)]).sort());
  }, TIMEOUT);
});
