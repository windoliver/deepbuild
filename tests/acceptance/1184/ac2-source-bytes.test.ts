import { describe, expect, it } from 'vitest';
import {
  BLOCKS, Script, bookDocument, bytesFailures, docId, fixtureHolds, frameOfTexel, freshFolder, judgesFailPlanted, none, openedFailures, panelShowsTheFrame,
  presentedWithNoError, requireGpu, runShow, scenario, shotOf, useBins, useFolder, xy,
} from './helpers.ts';

const ID = 'AC2 #1184.44f94b34';
const bin = useBins(['deep-show']);
const folder = useFolder();
const LENSED = docId(21);

describe(`${ID} a card shows its own block's source and nothing else`, () => {
  it(`${ID} each card's text equals its block's source bytes, so a card that shows the page's first block for every block fails, naming the block`, () => {
    requireGpu();
    fixtureHolds();
    judgesFailPlanted();
    expect(new Set(BLOCKS.map((b) => b.text)).size, 'the fixture: no two blocks of the page hold the same bytes, so one block\'s card can\'t pass for another\'s').toBe(BLOCKS.length);
    const evidence = freshFolder(folder(), 'evidence');
    const s = new Script();
    const shown = s.present(LENSED, bookDocument({ id: 'book-lens', reading: 'lens' }));
    const scope = s.scope();
    const views = BLOCKS.map((b) => { s.move(frameOfTexel(b.centre)); return s.viewOnTheFirstFrameAfter(); });
    const replies = runShow(bin('deep-show'), scenario({ evidence, shown: [LENSED], calls: s.calls }), 'the page with its lens, the pointer at each block\'s middle');
    presentedWithNoError(replies[shown], 'the page with reading: lens');
    panelShowsTheFrame(replies[scope], 'the panel of the page with its lens');
    const failures: string[] = [];
    BLOCKS.forEach((b, k) => {
      const where = `the pointer at the middle of ${b.id}, ${b.kind}, ${xy(frameOfTexel(b.centre))} px`;
      const { seen } = shotOf(evidence, replies[views[k]!], `the view with the pointer at the middle of ${b.id}`);
      const opened = openedFailures(seen, b.id, null, where);
      failures.push(...opened);
      if (!opened.length) failures.push(...bytesFailures(seen.lens, b, where));
    });
    none(failures, 'each card\'s text beside its block\'s source bytes');
  });
});
