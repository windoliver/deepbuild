import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, failsNaming, fmt, frameAt, framesOf, linearOf, look, luminance, none, requireMetal, runWithRays, samplesDrawn, useDir, useGpu, writeJson, type Planted } from './helpers.ts';
import { STRIP, lampId, lampX, orthoDown, pointOf, streetDoc } from './street.ts';

const gpu = useGpu();
const dir = useDir();
const FPS = 20;
const FRAMES = 60;
const RAMPED = 227;
const EXPORT_SAMPLES = 16;
const LIT_REACH = 2.6;

function litRegion(): [number, number][] {
  const pixels: [number, number][] = [];
  for (let py = 0; py < STRIP.size[1]; py++) for (let px = 0; px < STRIP.size[0]; px++) {
    const [x, y] = pointOf(STRIP, px, py);
    if (Math.hypot(x - lampX(RAMPED), y) <= LIT_REACH) pixels.push([px, py]);
  }
  return pixels;
}

function rampFailures(planted?: Planted): string[] {
  const out = dir();
  const doc = writeJson(out, 'street-ramp', streetDoc('street-ramp', orthoDown(STRIP), STRIP.size, { range: 4, ramp: { lamp: RAMPED, keys: [[0, 400], [FRAMES / FPS, 1600]] } }));
  const [reply] = runWithRays(gpu(), out, [{
    call: 'view3d', doc, look: look({ exportSamples: EXPORT_SAMPLES }), size: STRIP.size, fps: FPS, class: 'export', from: 0, frames: FRAMES, capture: 'every', targets: ['linear'], receipt: true,
  }], planted);
  const frames = framesOf(reply!, 'the export');
  const region = litRegion();
  expect(region.length, `${lampId(RAMPED)}'s lit region holds at least 400 pixels`).toBeGreaterThanOrEqual(400);
  const means = Array.from({ length: FRAMES }, (_, n) => {
    const f = frameAt(frames, n, 'the export');
    expect(samplesDrawn(f, `exported frame ${n}`), `exported frame ${n} draws the export's ${EXPORT_SAMPLES} samples`).toBe(EXPORT_SAMPLES);
    const plane = linearOf(out, f, STRIP.size, `exported frame ${n}`);
    return region.reduce((s, [px, py]) => s + luminance(plane.at(px, py)), 0) / region.length;
  });
  const failures: string[] = [];
  for (let n = 1; n < FRAMES; n++) if (!(means[n]! > means[n - 1]!)) failures.push(`frame ${n} reads a mean luminance of ${fmt(means[n]!)} nit over ${lampId(RAMPED)}'s lit region, not above frame ${n - 1}'s ${fmt(means[n - 1]!)}`);
  return failures;
}

describe(`${AC[4]} a lamp whose power ramps brightens its region in every frame`, () => {
  it(`${AC[4]} among the 512 lamps, ${lampId(RAMPED)} ramping linearly from 400 to 1,600 lm over 60 frames gives a mean luminance over its lit region that rises in every frame at the export's 16 samples`, () => {
    requireMetal();
    none(rampFailures(), 'the ramping lamp');
  }, TIMEOUT);

  it(`${AC[4]} the planted tree whose split order comes from an unstable sort reorders as the power changes, flickers and fails, naming the frames`, () => {
    requireMetal();
    failsNaming(rampFailures('unstable_split_order'), [/^frame \d+ reads a mean luminance/], 'unstable_split_order');
  }, TIMEOUT);
});
