import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, drawn, finalCall, frameOf, linearOf, none, pixelsWhere, useDir, useGpu, type Planted } from './helpers.ts';
import { BALL, CATCHER, KEY_ABOVE_THE_HORIZON, RADIUS, SIZE, MARGIN, ballOn, blocksWhere, catching, enough, key, meanOver, passesWithin, placeUnder, seesNothing } from './scene.ts';

const gpu = useGpu();
const dir = useDir();

function failuresUnderOneLight(planted?: Planted): string[] {
  const out = dir();
  const doc = ballOn('one-light', { material: catching('shadow'), ball: [0.7, 0.3, 0.1], lights: { key: key(1) } });
  const [reply] = drawn(gpu(), out, [finalCall(out, doc, { size: SIZE }, { samples: 1024 })], planted);
  const linear = linearOf(out, frameOf(reply!, 'the final'), SIZE, 'the final');
  const dark = blocksWhere((p) => placeUnder(KEY_ABOVE_THE_HORIZON, p) === 'shadow'); const open = blocksWhere((p) => placeUnder(KEY_ABOVE_THE_HORIZON, p) === 'light');
  enough(dark.length, 4, 'blocks inside the shadow'); enough(open.length, 20, 'blocks outside the shadow');
  const read = [...dark.map((b) => ({ ...b, want: 1, within: 0.02 })), ...open.map((b) => ({ ...b, want: 0, within: 0.01 }))].flatMap(({ at, pixels, want, within }) => {
    const alpha = meanOver(pixels, (x, y) => linear(x, y)[3]); const color = meanOver(pixels, (x, y) => Math.max(...linear(x, y).slice(0, 3)));
    return [
      ...(Math.abs(alpha - want) <= within ? [] : [`${CATCHER}: alpha ${alpha} for ${want} in the block at ${at.join(', ')}`]),
      ...(color === 0 ? [] : [`${CATCHER}: color ${color} for black in the block at ${at.join(', ')}`]),
    ];
  });
  const ball = pixelsWhere(SIZE, (x, y) => passesWithin(x + 0.5, y + 0.5, RADIUS - MARGIN)); const nothing = pixelsWhere(SIZE, (x, y) => seesNothing(x + 0.5, y + 0.5));
  enough(ball.length, 2000, 'pixels of the ball'); enough(nothing.length, 2000, 'pixels that see nothing');
  const ballOff = ball.filter(([x, y]) => linear(x, y)[3] !== 1); const nothingOff = nothing.filter(([x, y]) => linear(x, y)[3] !== 0);
  return [
    ...read,
    ...(ballOff.length ? [`${BALL}: ${ballOff.length} of its ${ball.length} pixels have an alpha other than 1`] : []),
    ...(nothingOff.length ? [`empty: ${nothingOff.length} of ${nothing.length} pixels that see no item have an alpha other than 0`] : []),
  ];
}

describe(`${AC[1]} a ball's shadow on a catcher under one distant light 45° up`, () => {
  it(`${AC[1]} at 1,024 samples the catcher is black with alpha 1 inside the shadow and 0 outside it, the ball's alpha is 1 and an empty pixel's 0`, () => {
    none(failuresUnderOneLight(), 'the final of the ball on a catcher');
  }, TIMEOUT);

  it(`${AC[1]} planted final_catcher_draws_lit_ground fails on the catcher's color, naming the catcher`, () => {
    expect(failuresUnderOneLight('final_catcher_draws_lit_ground').join('\n'), 'the lit ground\'s color is seen').toContain(`${CATCHER}: color`);
  }, TIMEOUT);
});
