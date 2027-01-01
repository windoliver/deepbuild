import { describe, expect, it } from 'vitest';
import {
  GAS, PUCK, PUSH, THROTTLE, TIMEOUT, appliedFailures, brief, docId, of, pushWorld, readsOf, rowsOf, sceneDocument, setControl, slider, useDeepShow, useScratch,
} from './helpers.ts';

const bin = useDeepShow();
const scratch = useScratch();
const DOC = docId('force');

describe('#6519 Q8: a set on a force reaches the body its applies_to names', () => {
  it('#6519.dc333f90 Q8 a set on a force whose applies_to names a body other than the force\'s ID reads applied, naming that body, and never no_target', () => {
    const document = sceneDocument('The pushed puck', 'A force that pushes a puck, its strength set by a slider: a #6519 acceptance fixture.', { [GAS]: slider('Gas', 0) }, pushWorld([PUCK], { control: GAS, each: 'entry', value: GAS }));
    const { reads } = readsOf(bin(), scratch(), DOC, document, (s) => setControl(s, GAS, 4, 30), of(GAS), 'the pushed puck');
    expect(reads.length, 'one entry of the slider').toBe(1);
    const read = reads[0]!;
    expect(rowsOf(read, THROTTLE).map((r) => r['target']), `the set targets the force ${PUSH}: ${brief(read.inputs, 600)}`).toEqual([PUSH]);
    expect(appliedFailures(read, THROTTLE, PUCK), `the set applies and names ${PUCK} among what changed`).toEqual([]);
  }, TIMEOUT);
});
