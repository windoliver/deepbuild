import { beforeAll, describe, expect, it } from 'vitest';
import { AC, KEEPS_LAST_LOOK, LAMP_DOC, LOST_FONT, RESOLVES, WEAK_LABEL, atLook, buildDeepShow, names, needControlDrawn, needFixture, showInOrder, showNearPairBothWays } from './helpers.ts';

const T = 60 * 60_000;

beforeAll(buildDeepShow, T);

describe('#5715 a look that can\'t be resolved is answered for itself', () => {
  it(`${AC.pair}: a lamp on a floor in a look whose stale and idle are 0.06 apart gets the same issue at look/asset, naming stale, idle and their distance, shown first and shown after another document, and no issue names an item's role`, () => {
    const { missing, itemsRole, differs } = showNearPairBothWays();
    expect([...missing, ...itemsRole, ...differs]).toEqual([]);
  }, T);

  it(`${AC.facts}: a look refused for a label's contrast gets an issue at look/asset naming the state, and one refused for a font the build doesn't ship gets one naming the font`, () => {
    needFixture(WEAK_LABEL, 'a label on inconclusive');
    needFixture(LOST_FONT, 'the font marginalia');
    needControlDrawn(showInOrder([{ doc: LAMP_DOC, look: RESOLVES }])[0]!);
    const failures = ([[WEAK_LABEL, 'inconclusive'], [LOST_FONT, 'marginalia']] as const).flatMap(([look, word]) => {
      const reply = showInOrder([{ doc: LAMP_DOC, look }])[0]!;
      return atLook(reply).some((issue) => names(issue, word)) ? [] : [`no issue at look/asset names ${word}: ${reply.outcome} ${JSON.stringify(reply.issues)}`];
    });
    expect(failures).toEqual([]);
  }, T);

  it(`${AC.twin}: planted, a hub that keeps the last document's look fails the first criterion's check: an issue names an item's role, or the issues depend on what was shown before`, () => {
    const { itemsRole, differs } = showNearPairBothWays(KEEPS_LAST_LOOK);
    expect([...itemsRole, ...differs], `the first criterion's check under planted ${KEEPS_LAST_LOOK}`).not.toEqual([]);
  }, T);
});
