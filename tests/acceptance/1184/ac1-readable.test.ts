import { describe, it } from 'vitest';
import {
  AUDITED_SPAN, BLOCKS, BLOCK_IDS, ITEM, Script, bookDocument, cardsFailFailures, claimId, claimOn, docId, drawnFailures, fixtureHolds, frameOfTexel, freshFolder,
  judgesFailPlanted, lookMinimum, none, once, openedFailures, pageIsDrawnFailures, panelShowsTheFrame, presentedWithNoError, readableFailures, requireGpu,
  requirementId, rowOfVerdict, runShow, scenario, shotOf, sizeOnFrame, throughLensFailures, unreadableFailures, useBins, useFolder, xy,
  type JsonObject,
} from './helpers.ts';

const ID = 'AC1 #1184.826d7a19';
const bin = useBins(['deep-show']);
const folder = useFolder();
const AUDIT: JsonObject = { kind: 'film.audit' };
const PLAIN = docId(11);
const LENSED = docId(12);
const BIG_CARDS = docId(13);
const POINTED = docId(14);

function audited(stored: Record<string, JsonObject>, claims: Record<string, JsonObject>, what: string): JsonObject[] {
  const evidence = freshFolder(folder(), 'evidence');
  const calls = Object.keys(claims).map((claim): JsonObject => ({ call: 'verdict', claim }));
  return runShow(bin('deep-show'), scenario({ evidence, stored, claims, calls }), what);
}

const pointedAtEachBlock = once(() => {
  const evidence = freshFolder(folder(), 'evidence');
  const s = new Script();
  const shown = s.present(POINTED, bookDocument({ id: 'book-lens', reading: 'lens' }));
  const scope = s.scope();
  const before = s.viewOnTheFirstFrameAfter();
  const views = BLOCKS.map((b) => { s.move(frameOfTexel(b.centre)); return s.viewOnTheFirstFrameAfter(); });
  const replies = runShow(bin('deep-show'), scenario({ evidence, shown: [POINTED], calls: s.calls }), 'the page with its lens, the pointer at each block\'s middle');
  presentedWithNoError(replies[shown], 'the page with reading: lens');
  panelShowsTheFrame(replies[scope], 'the panel of the page with its lens');
  return {
    before: shotOf(evidence, replies[before], 'the view before the pointer comes'),
    shots: views.map((v, k) => shotOf(evidence, replies[v], `the view with the pointer at the middle of ${BLOCKS[k]!.id}`)),
  };
});

describe(`${ID} a page of text on a book in 3D is held readable through its lens`, () => {
  it(`${ID} the page of 6 blocks on the book lying open at 35° to the view, 1.2 m from the camera on a 1920 × 1080 view, fails the readable rule without a lens, naming the item and its size`, () => {
    fixtureHolds();
    judgesFailPlanted();
    const replies = audited(
      { [PLAIN]: bookDocument({ id: 'book-plain', span: AUDITED_SPAN }) },
      { [claimId(1)]: claimOn(PLAIN, requirementId(1), AUDIT) },
      'the film audit of the page without a lens',
    );
    const row = rowOfVerdict(replies[0], requirementId(1), 'the verdict on the page without a lens');
    none(unreadableFailures(row, ITEM, sizeOnFrame(), lookMinimum(), 'the film audit of the page without a lens'), 'the page without a lens under the readable rule');
  });

  it(`${ID} with reading: lens, pointing at each block's center opens that block's card, and every card passes the readable rule`, () => {
    requireGpu();
    fixtureHolds();
    judgesFailPlanted();
    const minimum = lookMinimum();
    const { before, shots } = pointedAtEachBlock();
    none(pageIsDrawnFailures(before.picture), 'the fixture: the open book as the view draws it before the pointer comes');
    const failures = openedFailures(before.seen, null, null, 'before the pointer comes');
    BLOCKS.forEach((b, k) => {
      const shot = shots[k]!;
      const pointer = frameOfTexel(b.centre);
      const where = `the pointer at the middle of ${b.id}, ${b.kind}, ${xy(pointer)} px`;
      const opened = openedFailures(shot.seen, b.id, pointer, where);
      failures.push(...opened);
      if (!shot.seen.lens || opened.length) return;
      failures.push(...readableFailures(shot.seen.lens, minimum, where), ...drawnFailures(before.picture, shot.picture, shot.seen.lens, where));
    });
    none(failures, 'the 6 cards the pointer opens');
  });

  it(`${ID} the film audit records the item as read through its lens, each of its 6 cards passing the readable rule`, () => {
    fixtureHolds();
    judgesFailPlanted();
    const minimum = lookMinimum();
    const stricter: JsonObject = { kind: 'film.audit', readable: { min_size: minimum + 5 } };
    const lensed = bookDocument({ id: 'book-lens', reading: 'lens', span: AUDITED_SPAN });
    const bigCards = bookDocument({ id: 'book-big-cards', reading: 'lens', lens: { card_size: minimum + 9 }, span: AUDITED_SPAN });
    const replies = audited(
      { [LENSED]: lensed, [BIG_CARDS]: bigCards },
      {
        [claimId(2)]: claimOn(LENSED, requirementId(2), AUDIT),
        [claimId(3)]: claimOn(LENSED, requirementId(3), stricter),
        [claimId(4)]: claimOn(BIG_CARDS, requirementId(4), stricter),
      },
      'the film audit of the page with its lens',
    );
    const rowOf = (k: number, what: string) => rowOfVerdict(replies[k], requirementId(k + 2), what);
    none([
      ...throughLensFailures(rowOf(0, 'the verdict on the page with its lens'), ITEM, BLOCK_IDS, 'the film audit of the page with its lens'),
      ...cardsFailFailures(rowOf(1, 'the verdict under a stricter minimum'), ITEM, `the film audit of the same page under readable.min_size ${minimum + 5} px, which its ${minimum} px cards don't reach`),
      ...throughLensFailures(rowOf(2, 'the verdict on bigger cards'), ITEM, BLOCK_IDS, `the film audit of the page with lens.card_size ${minimum + 9} px under readable.min_size ${minimum + 5} px`),
    ], 'the film audit reads each block\'s card');
  });
});
