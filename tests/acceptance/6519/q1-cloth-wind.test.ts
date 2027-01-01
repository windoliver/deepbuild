import { describe, expect, it } from 'vitest';
import { GAS, SAIL, THROTTLE, TIMEOUT, appliedFailures, docId, of, readsOf, sailWorld, sceneDocument, setControl, slider, useDeepShow, useScratch } from './helpers.ts';

const bin = useDeepShow();
const scratch = useScratch();
const DOC = docId('sail');

describe('#6519 Q1: a wind that pushes only a cloth', () => {
  it('#6519.08734e3d Q1 an entry that sets a wind which pushes only a cloth reads applied true and lists the cloth\'s changed path, not no_target', () => {
    const document = sceneDocument('The sail', 'A cloth that only a wind pushes, the wind set by a slider: a #6519 acceptance fixture.', { [GAS]: slider('Gas', 0) }, sailWorld());
    const { reads } = readsOf(bin(), scratch(), DOC, document, (s) => setControl(s, GAS, 5, 30), of(GAS), 'the sail');
    expect(reads.length, 'one entry of the slider').toBe(1);
    expect(appliedFailures(reads[0]!, THROTTLE, SAIL), 'the set of the wind applies and the cloth\'s path is among what changed').toEqual([]);
  }, TIMEOUT);
});
