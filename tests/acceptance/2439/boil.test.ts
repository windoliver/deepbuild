import { describe, it } from 'vitest';
import { NOTEBOOK, cycleProblems, failsNaming, filmOf, handProblems, lookOf, none, pageProblems, paperGround, partsOf, sameProblems, still, stills, stroke, useBins, useFolders, type Box, type Paper, type Pencil } from './helpers.ts';

const bin = useBins(['deep-show']);
const folder = useFolders();
const PENCIL: Pencil = { wobble_px: 2, segment_px: 12, passes: 1, opacity: 1 };
const AMOUNT = 4;
const CYCLE = 3;
const TWO_CYCLES = [0, 1, 2, 3, 4, 5];
const HAND: Box = [90, 157, 360, 30];
const film = filmOf({ line: stroke('M 100 172 L 440 172') });
const boiling = (cycle: number, paper: Paper = NOTEBOOK) => lookOf(paperGround(paper), PENCIL, { hz: 8, amount_px: AMOUNT, cycle });
const page = { parts: partsOf(NOTEBOOK), unread: [HAND] };

describe('#2439 a look\'s boil redraws its strokes and never its paper', () => {
  it('a boil of three drawings moves the stroke from one to the next, repeats every third, and leaves the paper alone', () => {
    const drawings = stills(bin('deep-show'), folder(), film, boiling(CYCLE), TWO_CYCLES);
    const exact = still(bin('deep-show'), folder(), film, lookOf(paperGround(NOTEBOOK)));
    none([
      ...cycleProblems(drawings, CYCLE, HAND),
      ...drawings.flatMap((d, k) => [...pageProblems(d, page), ...handProblems(d, exact, PENCIL.wobble_px + AMOUNT, HAND)].map((f) => `drawing ${k}: ${f}`)),
    ], 'the boil');
  });

  it('reduced motion holds the first drawing', () => {
    const first = still(bin('deep-show'), folder(), film, boiling(CYCLE));
    const held = stills(bin('deep-show'), folder(), film, boiling(CYCLE), [1, 2], { reduced_motion: true });
    const [moving] = stills(bin('deep-show'), folder(), film, boiling(CYCLE), [1]);
    none(held.flatMap((d, i) => sameProblems(d, first, `held at frame ${i + 1}`)), 'the boil under reduced motion');
    failsNaming(sameProblems(moving!, first, 'held at frame 1'), 'held at frame 1', 'a boil that ignores reduced motion');
  });

  it('planted: a cycle of two drawings and paper that boils each fail', () => {
    const drawings = stills(bin('deep-show'), folder(), film, boiling(2), TWO_CYCLES);
    failsNaming(cycleProblems(drawings, CYCLE, HAND), 'drawing 2 is drawing 0 again', 'a cycle of two');
    failsNaming(cycleProblems(drawings, CYCLE, HAND), 'drawing 3 does not repeat drawing 0', 'a cycle of two');
    const shifted: Paper = { ...NOTEBOOK, rules: { ...NOTEBOOK.rules!, first: NOTEBOOK.rules!.first + 2 } };
    const [moved] = stills(bin('deep-show'), folder(), film, boiling(CYCLE, shifted), [1]);
    const faults = pageProblems(moved!, page);
    failsNaming(faults, 'the rules', 'paper that boils');
    failsNaming(faults.filter((f) => !f.startsWith('the rules')), 'the bare paper', 'paper that boils');
  });
});
