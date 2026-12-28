import { describe, expect, it } from 'vitest';
import { AC, CUBE, T, UNKNOWN_KIND, cubeSkippedFailures, presentAt6s, requireMetal, skippedAndNamedFailures, storybook, useDeepShow, withCube } from './helpers.ts';

const deepShow = useDeepShow();
const KNOWN_KIND = 'mark.box@1';

describe(`${AC.stillSkipped} a kind the build does not know is still skipped and named, as #389 wants`, () => {
  it(`${AC.stillSkipped} the castle with a ${CUBE} of ${UNKNOWN_KIND} is presented with one unknown_kind notice naming ${CUBE}, ${UNKNOWN_KIND} and items/${CUBE}/kind`, () => {
    const castle = storybook();
    const { replies } = presentAt6s(deepShow(), castle, [withCube(castle.doc, UNKNOWN_KIND)], ['issues']);
    expect(skippedAndNamedFailures(replies[0]!, 'the castle with an unknown cube', CUBE, UNKNOWN_KIND), 'how the unknown cube is not named').toEqual([]);
  }, T);

  it(`${AC.stillSkipped} the app's picture of the castle with a ${CUBE} of ${UNKNOWN_KIND} is the castle's own picture: the cube is skipped`, () => {
    const castle = storybook();
    requireMetal();
    expect(cubeSkippedFailures(deepShow(), castle, UNKNOWN_KIND), 'how the unknown cube is drawn').toEqual([]);
  }, T);

  it(`${AC.stillSkipped} planted: a ${CUBE} of the known kind ${KNOWN_KIND} gets no unknown_kind notice and changes the app's picture`, () => {
    const castle = storybook();
    const bin = deepShow();
    const { replies } = presentAt6s(bin, castle, [withCube(castle.doc, KNOWN_KIND)], ['issues']);
    expect(skippedAndNamedFailures(replies[0]!, 'the castle with a known cube', CUBE, KNOWN_KIND).join('\n')).toMatch(/gets 0 unknown_kind notices/);
    requireMetal();
    expect(cubeSkippedFailures(bin, castle, KNOWN_KIND).join('\n')).toMatch(/px, not none/);
  }, T);
});
