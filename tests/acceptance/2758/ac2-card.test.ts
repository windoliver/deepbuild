import { describe, it } from 'vitest';
import { BALL, CARD, drawing, yard } from './fixtures.ts';
import { AC, none, requireMetal, runGpu, shotsOf, useBin, useDir } from './helpers.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();

describe(`${AC[2]} the red card behind the ball`, () => {
  it(`${AC[2]} the card shows where the ball stood: its pixel count in camera A's object-ID pass equals its count with the ball removed, and leaves_out empty hides part of it`, () => {
    requireMetal();
    const out = dir();
    const { left, kept, bare } = shotsOf(out, {
      left: drawing(out, yard({ leavesOut: [BALL.id] })), kept: drawing(out, yard({ leavesOut: [] })), bare: drawing(out, yard({ ball: false })),
    }, (calls) => runGpu(gpu(), out, calls));
    const [through, hidden, whole] = [left.held(CARD), kept.held(CARD), bare.held(CARD)];
    console.log(`${AC[2]}: the card holds ${through} px through camera A, ${hidden} px with leaves_out empty and ${whole} px with the ball removed`);
    none([
      ...(hidden < whole ? [] : [`the ball hides none of the ${CARD}: ${hidden} px before it and ${whole} px without it`]),
      ...(through === whole ? [] : [`the ${CARD} holds ${through} px through camera A, which leaves the ball out, and ${whole} px with the ball removed`]),
    ], 'the card behind the ball');
  });
});
