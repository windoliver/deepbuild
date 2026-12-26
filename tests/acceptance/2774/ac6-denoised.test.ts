import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, drawn, finalCall, frameOf, framesOf, linearOf, none, pixelsWhere, useDir, useGpu, type JsonObject, type Planted, type Traced } from './helpers.ts';
import { BALL, CATCHER, KEY_ABOVE_THE_HORIZON, SIZE, ballOn, catching, enough, key, onFloor, placeUnder, uniformEnvironment } from './scene.ts';

const gpu = useGpu();
const dir = useDir();
const FRAME = 15;
const ROLLS_TO_ITS_PLACE: JsonObject = {
  channels: { roll: { target: `items/${BALL}/at/pos/0`, type: 'f32', keys: { start: { t: '0s', value: -0.3, interp: 'linear' }, stop: { t: '0.5s', value: 0, interp: 'linear' } } } },
};
interface Asked { from: number; frames: number; path: Traced }
const ALONE: Asked = { from: FRAME, frames: 1, path: { samples: 64, denoise: 'oidn' } };
const SEQUENCE: Asked = { from: 0, frames: FRAME + 1, path: { samples: 64, denoise: 'oidn' } };
const SETTLED: Asked = { from: FRAME, frames: 1, path: { samples: 1024 } };

function rolled(out: string, asked: Asked[], planted?: Planted): JsonObject[] {
  const environment = uniformEnvironment(out);
  const doc = ballOn('rolling-ball', { material: catching('shadow_and_ao'), ball: [0.7, 0.3, 0.1], lights: { key: key(1) }, environment: environment.sha, extra: ROLLS_TO_ITS_PLACE });
  return drawn(gpu(), out, asked.map(({ from, frames, path }) => finalCall(out, doc, { size: SIZE, assets: environment.assets, from, frames }, path)), planted);
}
function frame15Failures(planted?: Planted): string[] {
  const [alone, sequence] = rolled(dir(), [ALONE, SEQUENCE], planted);
  const one = frameOf(alone!, 'frame 15 alone'); const last = framesOf(sequence!, 'the sequence').find((f) => f['frame'] === FRAME);
  expect(last, 'the sequence gives its frame 15').toBeDefined();
  return ['linear', 'final'].flatMap((target) => {
    expect(one[target], `frame 15 alone names its ${target} target by a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
    return one[target] === last![target] ? [] : [`frame ${FRAME}: its ${target} target alone isn't the sequence's`];
  });
}

describe(`${AC[6]} a catcher's alpha in a denoised final`, () => {
  it(`${AC[6]} at 64 samples with oidn the alpha on 99% of the shadow's pixels is within 0.02 of the 1,024-sample frame's`, () => {
    const out = dir();
    const [clean, settled] = rolled(out, [ALONE, SETTLED]).map((reply, k) => linearOf(out, frameOf(reply, `frame 15, ${k}`), SIZE, `frame 15, ${k}`));
    const shadow = pixelsWhere(SIZE, (x, y) => { const p = onFloor(x + 0.5, y + 0.5); return p !== null && placeUnder(KEY_ABOVE_THE_HORIZON, p) === 'shadow'; });
    enough(shadow.length, 1500, 'pixels inside the shadow');
    const off = shadow.filter(([x, y]) => !(Math.abs(clean!(x, y)[3] - settled!(x, y)[3]) <= 0.02));
    none(off.length <= shadow.length * 0.01 ? [] : [`${CATCHER}: ${off.length} of ${shadow.length} pixels inside the shadow are over 0.02 off`], 'the denoised alpha');
  }, TIMEOUT);

  it(`${AC[6]} frame 15 denoised alone is the same bytes as frame 15 of the sequence`, () => {
    none(frame15Failures(), 'frame 15 alone');
  }, TIMEOUT);

  it(`${AC[6]} planted denoiser_reads_previous_frame gives frame 15 alone other bytes and fails, naming the frame`, () => {
    expect(frame15Failures('denoiser_reads_previous_frame').join('\n'), 'the previous frame is seen').toContain(`frame ${FRAME}`);
  }, TIMEOUT);
});
