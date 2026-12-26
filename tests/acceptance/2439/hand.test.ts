import { describe, expect, it } from 'vitest';
import { SIZE, failsNaming, filmOf, handProblems, inkMap, inkedPixels, lookOf, movedProblems, none, paperGround, played, sameProblems, still, stills, stroke, useBins, useFolders, type Box, type Pencil } from './helpers.ts';

const bin = useBins(['deep-show']);
const folder = useFolders();
const PLAIN = paperGround({});
const PENCIL: Pencil = { wobble_px: 4, segment_px: 12, passes: 1, opacity: 1 };
const HAND: Box = [0, 0, SIZE[0], 150];
const PEN: Box = [0, 160, SIZE[0], 110];
const two = filmOf({ curve: stroke('M 40 70 C 140 20 240 120 440 60'), pen: stroke('M 40 210 L 440 210', { line: 'pen' }) });
const flat = (id: string) => filmOf({ [id]: stroke('M 40 135 L 440 135') });
const DRAWN_ON = '2s';
const drawnOn = (id: string) => filmOf({ [id]: stroke('M 40 135 L 440 135', {}, [{ trim: { start: 0, end: 1, offset: 0 } }]) }, {
  span: DRAWN_ON,
  channels: { pen: { target: `items/${id}/params/ops/0/trim/end`, type: 'f32', keys: { k0: { t: '0s', value: 0, interp: 'linear' }, k1: { t: DRAWN_ON, value: 1, interp: 'linear' } } } },
});
const HALF = 8;
const LATER = 15;
const BEFORE_HALF: Box = [0, 100, 216, 70];
const PAST_HALF: Box = [264, 100, 216, 70];
const median = (values: number[]): number => values.sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

describe('#2439 a stroke in a pencil line is drawn by a hand', () => {
  it('it strays from the exact stroke by no more than its wobble and half its width, and a stroke naming an exact line keeps its outline', () => {
    const exact = still(bin('deep-show'), folder(), two, lookOf(PLAIN));
    const pencil = still(bin('deep-show'), folder(), two, lookOf(PLAIN, PENCIL));
    none([...handProblems(pencil, exact, PENCIL.wobble_px, HAND), ...sameProblems(pencil, exact, 'the stroke naming an exact line', PEN)], 'the pencil stroke');
  });

  it('three passes at half opacity are three strokes, darker where they cross and lighter where one runs alone', () => {
    const draw = (passes: number) => [...inkMap(still(bin('deep-show'), folder(), flat('line'), lookOf(PLAIN, { ...PENCIL, passes, opacity: 0.5 })))].filter((c) => c > 0.2);
    const alone = median(draw(1));
    expect(alone, 'one pass at half opacity is lighter than ink').toBeGreaterThan(0.25);
    expect(alone, 'one pass at half opacity is lighter than ink').toBeLessThan(0.6);
    const three = draw(3);
    expect(three.filter((c) => c > alone + 0.12).length, 'pixels where passes cross').toBeGreaterThan(200);
    expect(three.filter((c) => Math.abs(c - alone) < 0.06).length, 'pixels where one pass runs alone').toBeGreaterThan(200);
  });

  it('the drawing at a time is the same drawn cold, sought back to, and reached by playing', () => {
    const boiling = lookOf(PLAIN, PENCIL, { hz: 8, amount_px: 3, cycle: 3 });
    const film = drawnOn('line');
    const cold = still(bin('deep-show'), folder(), film, boiling, HALF);
    const [, , sought] = stills(bin('deep-show'), folder(), film, boiling, [2, LATER, HALF]);
    const run = played(bin('deep-show'), folder(), film, boiling, HALF + 1);
    none([
      ...handProblems(cold, still(bin('deep-show'), folder(), film, lookOf(PLAIN), HALF), PENCIL.wobble_px + 3),
      ...sameProblems(cold, sought!, 'sought back to'), ...sameProblems(cold, run[HALF]!, 'reached by playing'),
    ], 'one drawing for one time');
  });

  it('a stroke trimmed on keeps the part already drawn where it was', () => {
    const [half, later] = stills(bin('deep-show'), folder(), drawnOn('line'), lookOf(PLAIN, PENCIL), [HALF, LATER]);
    expect(inkedPixels(half!, PAST_HALF), 'nothing is drawn past the half yet').toBe(0);
    expect(inkedPixels(later!, PAST_HALF), 'the stroke went on past the half').toBeGreaterThan(200);
    none([
      ...handProblems(half!, still(bin('deep-show'), folder(), drawnOn('line'), lookOf(PLAIN), HALF), PENCIL.wobble_px),
      ...movedProblems(half!, later!, BEFORE_HALF),
    ], 'the stroke trimmed on');
  });

  it('planted: a hand past its wobble, a hand that never moves, a stroke reseeded as it grows and a drawing reseeded by playing each fail', () => {
    const exact = still(bin('deep-show'), folder(), two, lookOf(PLAIN));
    const wild = still(bin('deep-show'), folder(), two, lookOf(PLAIN, { ...PENCIL, wobble_px: 16 }));
    failsNaming(handProblems(wild, exact, PENCIL.wobble_px, HAND), 'the hand strays', 'a wobble four times the line\'s');
    failsNaming(handProblems(exact, exact, PENCIL.wobble_px, HAND), 'the hand never moves', 'an exact stroke');

    const half = still(bin('deep-show'), folder(), drawnOn('line'), lookOf(PLAIN, PENCIL), HALF);
    const reseeded = still(bin('deep-show'), folder(), drawnOn('other'), lookOf(PLAIN, PENCIL), LATER);
    failsNaming(movedProblems(half, reseeded, BEFORE_HALF), 'the part already drawn moved', 'a stroke with a new seed as it grows');
    const again = still(bin('deep-show'), folder(), drawnOn('other'), lookOf(PLAIN, PENCIL), HALF);
    failsNaming(sameProblems(half, again, 'reached by playing'), 'reached by playing', 'a drawing with a new seed');
  });
});
