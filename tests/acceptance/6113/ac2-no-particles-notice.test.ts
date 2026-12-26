import { describe, expect, it } from 'vitest';
import { AC, MISSPELT_PARTICLES, T, noUnknownKindFailures, presentAt6s, storybook, trailIdsOf, useDeepShow, withTrailKind } from './helpers.ts';

const deepShow = useDeepShow();

describe(`${AC.noNotice} a particles@1 item gets no unknown_kind notice from the core check`, () => {
  it(`${AC.noNotice} the storybook castle, whose only item of a kind main skipped is its particles@1 trail, is presented with no unknown_kind notice`, () => {
    const castle = storybook();
    expect(trailIdsOf(castle.doc).length, 'the storybook castle holds a particles@1 trail').toBeGreaterThan(0);
    const { replies } = presentAt6s(deepShow(), castle, [castle.doc], ['issues']);
    expect(noUnknownKindFailures(replies[0]!, 'the storybook castle'), 'unknown_kind notices on the castle').toEqual([]);
  }, T);

  it(`${AC.noNotice} planted: the castle whose trail is of the unregistered kind ${MISSPELT_PARTICLES} gets an unknown_kind notice`, () => {
    const castle = storybook();
    const { replies } = presentAt6s(deepShow(), castle, [withTrailKind(castle.doc, MISSPELT_PARTICLES)], ['issues']);
    expect(noUnknownKindFailures(replies[0]!, 'a trail of an unregistered kind').join('\n')).toMatch(/gets an unknown_kind notice/);
  }, T);
});
