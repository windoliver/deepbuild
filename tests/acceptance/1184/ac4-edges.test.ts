import { describe, it } from 'vitest';
import {
  SAMPLES, Script, bookDocument, docId, fixtureHolds, freshFolder, judgesFailPlanted, none, openedFailures, pageIsDrawnFailures, panelShowsTheFrame, presentedWithNoError,
  requireGpu, runShow, sampleFailures, scenario, shotOf, useBins, useFolder,
} from './helpers.ts';

const ID = 'AC4 #1184.f3dda741';
const bin = useBins(['deep-show']);
const folder = useFolder();
const LENSED = docId(41);

describe(`${ID} the card follows the pointer across the blocks' edges by the text's line boxes`, () => {
  it(`${ID} moving the pointer across a block's edge opens the next block's card on the first frame its center lies in that block, by the line boxes, at 20 sampled points along a line across the page`, () => {
    requireGpu();
    fixtureHolds();
    judgesFailPlanted();
    const evidence = freshFolder(folder(), 'evidence');
    const s = new Script();
    const shown = s.present(LENSED, bookDocument({ id: 'book-lens', reading: 'lens' }));
    const scope = s.scope();
    const before = s.viewOnTheFirstFrameAfter();
    const views = SAMPLES.map((sample) => { s.move(sample.at); return s.viewOnTheFirstFrameAfter(); });
    const replies = runShow(bin('deep-show'), scenario({ evidence, shown: [LENSED], calls: s.calls }), 'the pointer moved down the line across the page');
    presentedWithNoError(replies[shown], 'the page with reading: lens');
    panelShowsTheFrame(replies[scope], 'the panel of the page with its lens');
    const first = shotOf(evidence, replies[before], 'the view before the pointer comes');
    none(pageIsDrawnFailures(first.picture), 'the fixture: the open book as the view draws it before the pointer comes');
    const frames = views.map((v, k) => shotOf(evidence, replies[v], `the first frame after the pointer reaches sample ${k + 1}`).seen);
    none([...openedFailures(first.seen, null, null, 'before the pointer comes'), ...sampleFailures(frames, SAMPLES)], 'the card at the 20 sampled points');
  });
});
