import { beforeAll, describe, expect, it } from 'vitest';
import { AC, EXPORT_IN_HELD_LOOK, OTHER_FRAME, OWN_FRAME, buildDeepShow, exportOfTheFirstAfterTheSecond, showOfALooklessDocument } from './helpers.ts';

const T = 3 * 60 * 60_000;

beforeAll(buildDeepShow, T);

describe('#5734 an export of a flat document draws in the look its document names', () => {
  it(`${AC.sameBytes}: with two flat documents shown in looks that give the role moss two colors, a png_seq export of the first at t 0 has the frame bytes it has with the second never shown`, () => {
    expect(exportOfTheFirstAfterTheSecond()).toBe(OWN_FRAME);
  }, T);

  it(`${AC.twin}: planted, an export drawn in the look the hub holds fails the first criterion: the export of the first has the frame of the second document's look`, () => {
    expect(exportOfTheFirstAfterTheSecond(EXPORT_IN_HELD_LOOK)).toBe(OTHER_FRAME);
  }, T);

  it('scope: after a png_seq export of a flat document with a look of its own, a document that names no look is shown as it is without the export: the same outcome, issues and snapshot', () => {
    const without = showOfALooklessDocument(false);
    expect([without.outcome, typeof without.snapshot], 'the document that names no look is drawn').toEqual(['presented', 'string']);
    expect(showOfALooklessDocument(true)).toEqual(without);
  }, T);
});
