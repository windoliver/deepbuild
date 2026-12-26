import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, failsNaming, fmt, frameAt, framesOf, linearOf, look, luminance, none, requireMetal, runWithRays, samplesDrawn, useDir, useGpu, writeJson,
  type Planted,
} from './helpers.ts';
import { STRIP, lampId, lampX, orthoDown, pixelOf, pointOf, roadRadianceUnder, streetDoc } from './street.ts';

const gpu = useGpu();
const dir = useDir();
const RANGE = 4;
const REFERENCE_SAMPLES = 4096;
const SAMPLED = Array.from({ length: 20 }, (_, j) => 225 + 3 * j);
const ZERO_AT_ONE_SAMPLE = 'reads 0 nit at one sample per pixel';

function streetFailures(planted?: Planted): string[] {
  const out = dir();
  const doc = writeJson(out, 'street', streetDoc('street-512', orthoDown(STRIP), STRIP.size, { range: RANGE }));
  const call = { call: 'view3d', doc, look: look(), size: STRIP.size, class: 'render_back', frames: 1, capture: [0], targets: ['linear'], receipt: true };
  const [oneReply, referenceReply] = runWithRays(gpu(), out, [call, { ...call, samples: REFERENCE_SAMPLES }], planted);
  const oneFrame = frameAt(framesOf(oneReply!, 'the canonical frame'), 0, 'the canonical frame');
  const referenceFrame = frameAt(framesOf(referenceReply!, 'the reference'), 0, 'the reference');
  expect(samplesDrawn(oneFrame, 'the canonical frame'), 'the canonical frame draws one sample per pixel').toBe(1);
  expect(samplesDrawn(referenceFrame, 'the reference'), 'the reference draws 4,096 samples per pixel').toBe(REFERENCE_SAMPLES);
  const one = linearOf(out, oneFrame, STRIP.size, 'the canonical frame');
  const reference = linearOf(out, referenceFrame, STRIP.size, 'the reference');
  const failures: string[] = [];
  for (const k of SAMPLED) {
    const [px, py] = pixelOf(STRIP, lampX(k), 0).map(Math.round) as [number, number];
    const [x, y] = pointOf(STRIP, px, py);
    const alone = roadRadianceUnder(k, x, y, RANGE);
    const got = luminance(one.at(px, py));
    const want = luminance(reference.at(px, py));
    const where = `pixel (${px}, ${py}) under ${lampId(k)}`;
    if (!(want >= 0.5 * alone)) failures.push(`${where}: the 4,096-sample reference reads ${fmt(want)} nit where ${lampId(k)} alone gives ${fmt(alone)} nit, so the road there is drawn unlit`);
    if (!(Math.abs(got - want) <= 0.01 * want)) failures.push(`${where} ${got === 0 ? ZERO_AT_ONE_SAMPLE : `reads ${fmt(got)} nit at one sample per pixel`}, the 4,096-sample reference ${fmt(want)} nit (${fmt((100 * (got - want)) / want)}%)`);
  }
  return failures;
}

describe(`${AC[1]} the street of 512 lamps at one sample per pixel against its 4,096-sample reference`, () => {
  it(`${AC[1]} 512 point lamps 3 m high, 10 m apart, range 4 m: the canonical frame at one sample per pixel equals the 4,096-sample reference within 1% at 20 lit road pixels under lamps across 64 in view`, () => {
    requireMetal();
    none(streetFailures(), 'the street at one sample per pixel');
  }, TIMEOUT);

  it(`${AC[1]} the planted sampler that picks lights uniformly reads 0 at most of the 20 pixels and fails, naming them`, () => {
    requireMetal();
    const failures = streetFailures('uniform_light_pick');
    failsNaming(failures, [/^pixel \(\d+, \d+\) under lamp_\d{3} reads 0 nit at one sample per pixel/], 'uniform_light_pick');
    const zeros = failures.filter((f) => f.includes(ZERO_AT_ONE_SAMPLE));
    expect(zeros.length, `uniform_light_pick reads 0 at most of the 20 pixels, naming each:\n  ${failures.join('\n  ')}`).toBeGreaterThan(SAMPLED.length / 2);
  }, TIMEOUT);
});
