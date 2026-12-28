import { describe, expect, it } from 'vitest';
import { AC, BLACK, TIMEOUT, WHITE, drawn, finalCall, frameOf, linearOf, none, pixelsWhere, realtimeCall, useDir, useGpu, type Planted } from './helpers.ts';
import { CATCHER, KEY_ABOVE_THE_HORIZON, SIZE, ballOn, catching, enough, key, onFloor, placeUnder } from './scene.ts';
import { liftedFrom } from './pages.ts';

const gpu = useGpu();
const dir = useDir();

function failuresBesideRealTime(strengths: number[], planted?: Planted): string[] {
  const out = dir();
  const calls = strengths.flatMap((strength) => {
    const doc = ballOn(`strength-${strength}`, { material: catching('shadow', strength), ball: [0.7, 0.3, 0.1], lights: { key: key(1) } });
    return [finalCall(out, doc, { size: SIZE }, { samples: 256 }), realtimeCall(out, doc, { size: SIZE, ground: WHITE }), realtimeCall(out, doc, { size: SIZE, ground: BLACK })];
  });
  const pictures = drawn(gpu(), out, calls, planted).map((reply, k) => linearOf(out, frameOf(reply, `picture ${k}`), SIZE, `picture ${k}`));
  const catcher = pixelsWhere(SIZE, (x, y) => onFloor(x + 0.5, y + 0.5) !== null);
  const shadow = catcher.filter(([x, y]) => placeUnder(KEY_ABOVE_THE_HORIZON, onFloor(x + 0.5, y + 0.5)!) === 'shadow');
  enough(shadow.length, catcher.length * 0.08, 'pixels of the shadow, over 5% of the catcher');
  return strengths.flatMap((strength, k) => {
    const [traced, onWhite, onBlack] = pictures.slice(3 * k, 3 * k + 3); const live = liftedFrom(onWhite!, onBlack!);
    const shades = shadow.map(([x, y]) => live(x, y)[3]).sort((p, q) => p - q);
    expect(Math.abs(shades[shades.length >> 1]! - strength), `the real-time catcher at a strength of ${strength} reads ${shades[shades.length >> 1]} in the middle of its shadow's pixels`).toBeLessThan(0.02);
    const off = catcher.filter(([x, y]) => !(Math.abs(traced!(x, y)[3] - live(x, y)[3]) <= 0.1));
    return off.length <= catcher.length * 0.05 ? [] : [`${CATCHER}: at a strength of ${strength}, ${off.length} of its ${catcher.length} pixels are over 0.1 off the real-time frame's alpha`];
  });
}

describe(`${AC[5]} the catcher's alpha in a final beside the real-time frame's`, () => {
  it(`${AC[5]} at strengths of 1 and 0.5 the two agree within 0.1 on 95% of the catcher's pixels`, () => {
    none(failuresBesideRealTime([1, 0.5]), 'the final beside the real-time frame');
  }, TIMEOUT);

  it(`${AC[5]} planted final_ignores_catch_strength fails at a strength of 0.5, naming the catcher`, () => {
    expect(failuresBesideRealTime([0.5], 'final_ignores_catch_strength').join('\n'), 'the ignored strength is seen').toContain(CATCHER);
  }, TIMEOUT);
});
