import { describe, expect, it } from 'vitest';
import {
  GUST, MODE, PUCK, TIMEOUT, brief, choice, docId, of, pushWorld, readsOf, rowsOf, sceneDocument, setControl, useDeepShow, useScratch,
  type InputRead, type JsonValue,
} from './helpers.ts';

const bin = useDeepShow();
const scratch = useScratch();
const DOC = docId('mode');
const OPTIONS = ['calm', 'gale'];

function modeDocument() {
  const world = pushWorld([PUCK], { control: MODE, each: 'change', value: MODE }, GUST);
  return sceneDocument('The gale switch', 'A choice whose change sets a force on a puck: a #6519 acceptance fixture.', { [MODE]: choice('Mode', OPTIONS) }, world);
}

function played(second: JsonValue, evidence: string): InputRead[] {
  const { reads } = readsOf(bin(), evidence, DOC, modeDocument(), (s) => {
    setControl(s, MODE, 'gale', 20);
    setControl(s, MODE, second, 40);
  }, of(MODE), `the switch set to gale, then to ${brief(second)}`);
  expect(reads.length, 'two entries of the choice').toBe(2);
  return reads;
}

const answer = (r: InputRead) => ({ inputs: r.inputs, read_by: r.read_by, changed: r.changed, dropped: r.dropped, why: r.why });

describe('#6519 Q2: a choice written by name, then by the index of the same choice', () => {
  it('#6519.e3d0d095 Q2 the second entry, written by the index of the choice the first named, derives no each: change row and reads as the track written by name twice', () => {
    const evidence = scratch();
    const byName = played('gale', evidence);
    const byIndex = played(OPTIONS.indexOf('gale'), evidence);
    expect(rowsOf(byName[0]!, GUST).map((r) => r['applied']), `the first entry, a change from calm, derives the gust and it applies: ${brief(byName[0]!.raw, 900)}`).toEqual([true]);
    expect(rowsOf(byIndex[1]!, GUST), `the entry written by index derives no gust row: ${brief(byIndex[1]!.raw, 900)}`).toEqual([]);
    expect(answer(byIndex[1]!), 'the entry written by index reads the same as the second entry written by name').toEqual(answer(byName[1]!));
  }, TIMEOUT);
});
