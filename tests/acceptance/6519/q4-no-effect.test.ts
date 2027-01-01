import { describe, expect, it } from 'vitest';
import {
  GAS, LATER_IN_STEP, PUCK, THROTTLE, TIMEOUT, brief, docId, of, pushWorld, readsOf, rowRead, rowsOf, sceneDocument, setControl, slider, useDeepShow, useScratch,
} from './helpers.ts';

const bin = useDeepShow();
const scratch = useScratch();
const DOC = docId('same');

describe('#6519 Q4: an input that applies but changes nothing reads no_effect', () => {
  it('#6519.4b96838c Q4 a set that repeats the value it already holds reads applied false with not_applied no_effect, and a set the next entry on its slot overrides still reads replaced', () => {
    const document = sceneDocument('The steady push', 'A slider that sets a force on a puck, set twice to one value: a #6519 acceptance fixture.', { [GAS]: slider('Gas', 0) }, pushWorld([PUCK], { control: GAS, each: 'entry', value: GAS }));
    const { entries, reads } = readsOf(bin(), scratch(), DOC, document, (s) => {
      setControl(s, GAS, 2, 20);
      setControl(s, GAS, 2, 40);
      setControl(s, GAS, 5, 60);
      setControl(s, GAS, 3, 60, LATER_IN_STEP);
    }, of(GAS), 'the steady push');
    expect(entries.length, 'four entries of the slider').toBe(4);
    expect(entries[2]!.step, `the last two entries share a step: ${brief(entries)}`).toBe(entries[3]!.step);
    const read = (n: number) => rowsOf(reads[n]!, THROTTLE).map(rowRead);
    expect(read(0), `the first set changes the push: ${brief(reads[0]!.raw, 900)}`).toEqual([{ applied: true, why: null, because: null }]);
    expect({ rows: read(1), dropped: reads[1]!.dropped }, `the repeated set: ${brief(reads[1]!.raw, 900)}`)
      .toEqual({ rows: [{ applied: false, why: 'not_applied', because: 'no_effect' }], dropped: 'world_input' });
    expect(read(2), `the set the next entry of its step overrides: ${brief(reads[2]!.raw, 900)}`).toEqual([{ applied: false, why: 'not_applied', because: 'replaced' }]);
  }, TIMEOUT);
});
