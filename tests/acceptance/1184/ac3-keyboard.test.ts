import { describe, expect, it } from 'vitest';
import {
  BLOCK_IDS, ITEM, READING_ORDER, Script, bookDocument, docId, fixtureHolds, focusOf, freshFolder, judgesFailPlanted, none, once, openedFailures, presentedWithNoError,
  requireGpu, runShow, scenario, shotOf, useBins, useFolder, walkFailures,
  type JsonObject, type Stop,
} from './helpers.ts';

const ID = 'AC3 #1184.2a77c9d1';
const bin = useBins(['deep-show']);
const folder = useFolder();
const LENSED = docId(31);
const PRESSES_TO_ENTER = 2;
const lensed = (): JsonObject => bookDocument({ id: 'book-lens', reading: 'lens' });

function tabsThatReachTheFirstBlock(): number {
  const evidence = freshFolder(folder(), 'evidence');
  const s = new Script();
  const shown = s.present(LENSED, lensed());
  const nothing = s.scope();
  const after = Array.from({ length: PRESSES_TO_ENTER }, () => { s.key('Tab'); return s.scope(); });
  const replies = runShow(bin('deep-show'), scenario({ evidence, shown: [LENSED], calls: s.calls }), 'Tab from the page');
  presentedWithNoError(replies[shown], 'the page with reading: lens');
  expect(focusOf(replies[nothing], 'the scope before any key'), 'before any key no block of the page has the focus').not.toBe(BLOCK_IDS[0]);
  const foci = after.map((i, k) => focusOf(replies[i], `the scope after Tab ${k + 1}`));
  const tabs = foci.indexOf(BLOCK_IDS[0]!) + 1;
  expect(tabs, `Tab from the page reaches its first block, ${BLOCK_IDS[0]}, within ${PRESSES_TO_ENTER} presses (the page's own stop, where it has one, then the block): the item ${ITEM} has no keyboard path; the focus after each press: ${JSON.stringify(foci)}`).toBeGreaterThan(0);
  return tabs;
}

const walked = once(() => {
  const tabs = tabsThatReachTheFirstBlock();
  const evidence = freshFolder(folder(), 'evidence');
  const s = new Script();
  const shown = s.present(LENSED, lensed());
  const before = s.viewOnTheFirstFrameAfter();
  for (let k = 1; k < tabs; k++) s.key('Tab');
  const stop = (): [number, number] => [s.scope(), s.viewOnTheFirstFrameAfter()];
  const forward = READING_ORDER.map(() => { s.key('Tab'); return stop(); });
  const back = READING_ORDER.slice(1).map(() => { s.key('Tab', true); return stop(); });
  s.key('Escape');
  const escaped = stop();
  const replies = runShow(bin('deep-show'), scenario({ evidence, shown: [LENSED], calls: s.calls }), 'Tab through the page\'s blocks, Shift-Tab back, then Esc');
  presentedWithNoError(replies[shown], 'the page with reading: lens');
  const read = ([scope, view]: [number, number], what: string): Stop => ({ focus: focusOf(replies[scope], `the scope ${what}`), seen: shotOf(evidence, replies[view], `the view ${what}`).seen });
  return {
    before: shotOf(evidence, replies[before], 'the view before any key').seen,
    forward: forward.map((at, k) => read(at, `after Tab ${k + 1} of ${READING_ORDER.length}`)),
    back: back.map((at, k) => read(at, `after Shift-Tab ${k + 1} of ${READING_ORDER.length - 1}`)),
    escaped: read(escaped, 'after Esc'),
  };
});

describe(`${ID} the page is read by the keyboard alone`, () => {
  it(`${ID} Tab from the page reaches all 6 blocks in reading order and Shift-Tab returns through them, with the card on each, so a lens with no keyboard path fails, naming the item`, () => {
    requireGpu();
    fixtureHolds();
    judgesFailPlanted();
    const { before, forward, back } = walked();
    none([
      ...openedFailures(before, null, null, 'before any key'),
      ...walkFailures(forward, READING_ORDER, 'Tab'),
      ...walkFailures(back, [...READING_ORDER].reverse().slice(1), 'Shift-Tab'),
    ], 'the keyboard\'s path through the page');
  });

  it('Scope: Esc closes it', () => {
    requireGpu();
    const { back, escaped } = walked();
    const last = back[back.length - 1]!;
    none(openedFailures(last.seen, BLOCK_IDS[0]!, null, 'the fixture: before Esc, the focus back on the first block'), 'the card that Esc is to close');
    none(openedFailures(escaped.seen, null, null, `after Esc, the focus on ${escaped.focus ?? 'nothing'}`), 'the card after Esc');
  });
});
