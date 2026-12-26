import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, failsNaming, finalOf, frameAt, framesOf, look, none, requireMetal, runWithRays, useDir, useGpu, writeJson, type JsonObject, type Planted,
} from './helpers.ts';
import { CLOSE, exposureFor, orthoDown, streetDoc } from './street.ts';

const gpu = useGpu();
const dir = useDir();
const FPS = 20;
const RESTS_FROM = 20;
const WINDOW = 8;
const COMPARED = [RESTS_FROM + WINDOW, 40];

function restFailures(planted?: Planted): string[] {
  const out = dir();
  const doc = writeJson(out, 'colored-street-step', streetDoc('colored-street-step', orthoDown(CLOSE), CLOSE.size, { range: 12, colored: true, ramp: { lamp: 256, keys: [[0, 200], [0.9, 200], [0.95, 1600]] } }));
  const call = { call: 'view3d', doc, look: look({ live: 1, exportSamples: 4, history: true, exposure: exposureFor(0.15) }), size: CLOSE.size, fps: FPS, targets: ['final'], receipt: true };
  const canonical = COMPARED.map((n): JsonObject => ({ ...call, class: 'render_back', from: n, frames: 1, capture: [n] }));
  const [live, ...backs] = runWithRays(gpu(), out, [{ ...call, class: 'live', from: 0, frames: COMPARED.at(-1)! + 1, capture: COMPARED }, ...canonical], planted);
  const liveFrames = framesOf(live!, 'the live view');
  const failures: string[] = [];
  COMPARED.forEach((n, i) => {
    const a = finalOf(out, frameAt(liveFrames, n, 'the live view'), `the live view at frame ${n}`).image;
    const b = finalOf(out, frameAt(framesOf(backs[i]!, `the render-back of frame ${n}`), n, `the render-back of frame ${n}`), `the render-back of frame ${n}`).image;
    expect([a.width, a.height], `the live view and the render-back of frame ${n} are one size`).toEqual([b.width, b.height]);
    const off: string[] = [];
    for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) {
      const o = (y * a.width + x) * 4;
      const la = [0, 1, 2].map((c) => a.rgba[o + c]!); const lb = [0, 1, 2].map((c) => b.rgba[o + c]!);
      if (la.some((v, c) => Math.abs(v - lb[c]!) > 1)) off.push(`pixel (${x}, ${y}) live [${la.join(', ')}] canonical [${lb.join(', ')}]`);
    }
    const total = a.width * a.height;
    if (off.length > 0.01 * total) failures.push(`frame ${n}: ${off.length} of ${total} pixels (${((100 * off.length) / total).toFixed(2)}%) differ from the canonical frame by more than one code value; ${off.slice(0, 10).join('; ')}`);
  });
  return failures;
}

describe(`${AC[3]} the live view at rest converges to the canonical frame`, () => {
  it(`${AC[3]} in the street of 512 lamps in three colours with overlapping ranges, after one lamp's power steps and the view rests at frame 20, the live view through its window of 8 is within one code value of the render-back at 99% of pixels at frames 28 and 40`, () => {
    requireMetal();
    none(restFailures(), 'the live view at rest');
  }, TIMEOUT);

  it(`${AC[3]} the planted live view that keeps reusing its window's samples at rest stays off the canonical frame and fails, naming the pixels`, () => {
    requireMetal();
    failsNaming(restFailures('window_reuse_at_rest'), [/pixel \(\d+, \d+\) live \[/], 'window_reuse_at_rest');
  }, TIMEOUT);
});
