import { describe, expect, it } from 'vitest';
import { NOTEBOOK, card, edgeProblems, exported, failsNaming, filmOf, handProblems, live, lookOf, none, pageProblems, paperGround, partsOf, sameProblems, stills, stroke, useBins, useFolders, type Box, type Pencil } from './helpers.ts';

const bin = useBins(['deep-gpu', 'deep-show']);
const folder = useFolders();
const PENCIL: Pencil = { wobble_px: 3, segment_px: 12, passes: 2, opacity: 0.8 };
const AMOUNT = 3;
const CARDS: Box[] = [[200, 60, 120, 60]];
const HAND: Box = [90, 157, 360, 30];
const FRAMES = [0, 1, 2, 3, 4, 5];
const film = filmOf({ card: card(CARDS[0]!), line: stroke('M 100 172 L 440 172') }, { span: '0.75s' });
const look = lookOf(paperGround(NOTEBOOK), PENCIL, { hz: 8, amount_px: AMOUNT, cycle: 3 });
const page = { parts: partsOf(NOTEBOOK), cards: CARDS, unread: [HAND] };

describe('#2439 the live path, a still and an export draw one paper and one hand', () => {
  it('every exported frame is the still at its time, on a ruled page with a boiling pencil stroke', () => {
    const frames = exported(bin('deep-show'), folder(), film, look);
    const at = stills(bin('deep-show'), folder(), film, look, FRAMES);
    const [exact] = stills(bin('deep-show'), folder(), film, lookOf(paperGround(NOTEBOOK)), [1]);
    expect(frames.length, 'the export writes one PNG a frame').toBe(FRAMES.length);
    none([
      ...frames.flatMap((f, k) => sameProblems(f, at[k]!, `exported frame ${k}`)),
      ...pageProblems(frames[1]!, page), ...handProblems(frames[1]!, exact!, PENCIL.wobble_px + AMOUNT, HAND),
    ], 'the export');
    failsNaming(sameProblems(frames[1]!, at[2]!, 'exported frame 1'), 'exported frame 1', 'an export of another drawing');
  });

  it('the live path draws the still\'s rules and pencil stroke within anti-aliasing, and another drawing of the stroke or a page with no rules is told apart', () => {
    const shown = live(bin('deep-gpu'), folder(), film, look, [1, 2]);
    const [at] = stills(bin('deep-show'), folder(), film, look, [1]);
    const [exact] = live(bin('deep-gpu'), folder(), film, lookOf(paperGround(NOTEBOOK)), [1]);
    none([...pageProblems(shown[0]!, page), ...handProblems(shown[0]!, exact!, PENCIL.wobble_px + AMOUNT, HAND), ...edgeProblems(shown[0]!, at!)], 'the live path');
    failsNaming(edgeProblems(shown[1]!, at!), 'past anti-aliasing', 'a live path with a hand of its own');
    const [bare] = live(bin('deep-gpu'), folder(), film, lookOf(paperGround({}), PENCIL, { hz: 8, amount_px: AMOUNT, cycle: 3 }), [1]);
    failsNaming(edgeProblems(bare!, at!), 'past anti-aliasing', 'a live path with no rules');
  });
});
