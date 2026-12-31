import { describe, expect, it } from 'vitest';
import {
  GAS, LATER_IN_STEP, PUCK, THROTTLE, TIMEOUT, brief, docId, of, pushWorld, readsOf, rowRead, rowsOf, sceneDocument, setControl, slider, useDeepShow, useScratch,
} from './helpers.ts';

const bin = useDeepShow();
const scratch = useScratch();
const DOC = docId('slot');

describe('#6519 Q6: two entries at one step on one slot are never swapped', () => {
  it('#6519.3314d455 Q6 of two entries at one step on the same slot the first reads replaced and the second applied, each with its own one row', () => {
    const document = sceneDocument('The changed push', 'A slider whose changes set a force on a puck, changed twice inside one step: a #6519 acceptance fixture.', { [GAS]: slider('Gas', 0) }, pushWorld([PUCK], { control: GAS, each: 'change', value: GAS }));
    const { entries, reads } = readsOf(bin(), scratch(), DOC, document, (s) => {
      setControl(s, GAS, 1, 10);
      setControl(s, GAS, 3, 30);
      setControl(s, GAS, 1, 30, LATER_IN_STEP);
    }, of(GAS), 'the changed push');
    expect(entries.length, 'three entries of the slider').toBe(3);
    expect(entries[1]!.step, `the last two entries share a step: ${brief(entries)}`).toBe(entries[2]!.step);
    const read = (n: number) => rowsOf(reads[n]!, THROTTLE).map(rowRead);
    expect({ first: read(1), second: read(2) }, `the two entries of one step: ${brief(reads[1]!.raw, 900)} | ${brief(reads[2]!.raw, 900)}`).toEqual({
      first: [{ applied: false, why: 'not_applied', because: 'replaced' }],
      second: [{ applied: true, why: null, because: null }],
    });
  }, TIMEOUT);
});
