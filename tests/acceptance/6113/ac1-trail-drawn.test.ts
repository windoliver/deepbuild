import { describe, expect, it } from 'vitest';
import { AC, AT, MISSPELT_PARTICLES, STORYBOOK, T, TRAIL_PX, requireMetal, storybook, trailDrawnFailures, trailIdsOf, useDeepShow, withTrailKind, withoutTrail } from './helpers.ts';

const deepShow = useDeepShow();

describe(`${AC.drawn} the storybook castle, presented in the app, draws its sparkle trail`, () => {
  it(`${AC.drawn} the app's picture of ${STORYBOOK} at ${AT} differs from the same document with the trail removed in at least ${TRAIL_PX} px`, () => {
    const castle = storybook();
    expect(trailIdsOf(castle.doc).length, 'the storybook castle holds a particles@1 trail').toBeGreaterThan(0);
    requireMetal();
    expect(trailDrawnFailures(deepShow(), castle, castle.doc, 'the storybook castle'), 'how the trail misses the app picture').toEqual([]);
  }, T);

  it(`${AC.drawn} planted: the castle whose trail is of the unregistered kind ${MISSPELT_PARTICLES}, and the castle with no trail, each differ from the castle without its trail in fewer than ${TRAIL_PX} px`, () => {
    const castle = storybook();
    requireMetal();
    const bin = deepShow();
    expect(trailDrawnFailures(bin, castle, withTrailKind(castle.doc, MISSPELT_PARTICLES), 'a trail of an unregistered kind').join('\n')).toMatch(new RegExp(`not at least ${TRAIL_PX}`));
    expect(trailDrawnFailures(bin, castle, withoutTrail(castle.doc), 'no trail').join('\n')).toMatch(/in 0 px, not at least/);
  }, T);
});
