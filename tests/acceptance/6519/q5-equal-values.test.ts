import { describe, expect, it } from 'vitest';
import {
  GAS, LATER_IN_STEP, PUCK, THROTTLE, TIMEOUT, brief, docId, of, pushWorld, readsOf, reasonName, rowsOf, sceneDocument, setControl, slider, useDeepShow, useScratch,
} from './helpers.ts';

const bin = useDeepShow();
const scratch = useScratch();
const DOC = docId('twice');

describe('#6519 Q5: two equal entries at one step each read their own row', () => {
  it('#6519.52791be3 Q5 two entries at one step with equal values on an input that is not change-only each read their own input row, and neither reads not_read', () => {
    const document = sceneDocument('The double push', 'A slider set twice to one value inside one step, each entry setting a force on a puck: a #6519 acceptance fixture.', { [GAS]: slider('Gas', 0) }, pushWorld([PUCK], { control: GAS, each: 'entry', value: GAS }));
    const { entries, reads } = readsOf(bin(), scratch(), DOC, document, (s) => {
      setControl(s, GAS, 4, 30);
      setControl(s, GAS, 4, 30, LATER_IN_STEP);
    }, of(GAS), 'the double push');
    expect(entries.map((e) => e.step), `two entries at one step: ${brief(entries)}`).toEqual([entries[0]!.step, entries[0]!.step]);
    const seen = reads.map((r) => ({ rows: rowsOf(r, THROTTLE).length, why: reasonName(r.why), dropped: r.dropped }));
    expect(seen.map((s) => s.rows), `each entry reads one row of ${THROTTLE}: ${reads.map((r) => brief(r.raw, 700)).join(' | ')}`).toEqual([1, 1]);
    expect(seen.map((s) => s.why === 'not_read' || s.dropped === 'logic'), 'neither entry reads not_read').toEqual([false, false]);
  }, TIMEOUT);
});
