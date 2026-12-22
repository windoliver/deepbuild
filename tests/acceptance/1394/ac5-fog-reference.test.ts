import { describe, expect, it } from 'vitest';
import { HALL, hallDoc } from './fixtures.ts';
import { AC, RGB, TIMEOUT, extinction, firstFrame, floatsOf, idsOf, liveCall, mediaOf, obj, pictureOf, referenceCall, requireMetal, runGpu, samplesOf, useDir, useGpu, writeJson } from './helpers.ts';
import { colorGap, hallRay, hallSingleScatter, hallSpan, ssim } from './reference.ts';

const gpu = useGpu();
const dir = useDir();
const SAMPLES = 4096;
const [W, H] = HALL.size;
const SHAFTS = { x0: 8, y0: 6, x1: 120, y1: 54 };
const READ: [number, number][] = [[20, 12], [28, 40], [36, 24], [40, 50], [52, 14], [60, 30], [64, 45], [72, 20], [80, 36], [90, 48], [100, 16], [112, 32]];

describe(`${AC[5]} live fog against the CPU reference`, () => {
  it(`${AC[5]} the reference at one scatter is the f64 quadrature of the fixture's shafts within 4 standard errors and 3% at 12 pixels`, () => {
    const out = dir(); const doc = writeJson(out, 'hall', hallDoc());
    const reply = samplesOf(runGpu(gpu(), out, [referenceCall({ doc, size: HALL.size, samples: SAMPLES, scatters: 1 })])[0]!, SAMPLES, 'the reference at one scatter');
    const frame = firstFrame(reply, 'the reference at one scatter'); const mean = pictureOf(out, frame['linear'], HALL.size, 'the reference'); const se = pictureOf(out, frame['se'], HALL.size, 'its standard error');
    const off: string[] = [];
    for (const [x, y] of READ) {
      const want = hallSingleScatter(x, y);
      RGB.forEach((name, c) => {
        const [got, error] = [mean(x, y)[c]!, se(x, y)[c]!];
        if (!(error > 0 && error < 0.1 * want[c]! && Math.abs(got - want[c]!) <= 4 * error + 0.03 * want[c]!)) off.push(`(${x}, ${y}) ${name}: ${got} ± ${error} over ${SAMPLES} samples, the quadrature ${want[c]}`);
      });
    }
    expect(off, 'pixels where the reference strays from the quadrature').toEqual([]);
  }, TIMEOUT);

  it(`${AC[5]} live is under ΔE2000 2.5 from the reference on at least 95% of the sky's fog pixels, with SSIM above 0.95 over the shafts, of one medium by its hash`, () => {
    requireMetal();
    const thick = Math.max(...Array.from({ length: W * H }, (_, k) => hallSpan(hallRay((k % W) + 0.5, Math.floor(k / W) + 0.5)))) * Math.max(...extinction(HALL.medium));
    expect(thick, 'the fixture\'s greatest optical depth is under 1').toBeLessThan(1);
    const out = dir(); const doc = writeJson(out, 'hall', hallDoc());
    const [live, reference] = runGpu(gpu(), out, [liveCall({ doc, size: HALL.size }), referenceCall({ doc, size: HALL.size, samples: SAMPLES })]);
    const drawn = firstFrame(live!, 'the live fog'); const traced = firstFrame(samplesOf(reference!, SAMPLES, 'the reference'), 'the reference');
    const a = pictureOf(out, drawn['linear'], HALL.size, 'the live fog'); const b = pictureOf(out, traced['linear'], HALL.size, 'the reference'); const ids = idsOf(out, drawn, 'the live fog');
    let sky = 0; let near = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (ids(x, y) !== null || hallSpan(hallRay(x + 0.5, y + 0.5)) === 0) continue;
      sky += 1; if (colorGap(a(x, y), b(x, y)) < 2.5) near += 1;
    }
    const alike = ssim(a, b, SHAFTS);
    const spread = floatsOf(out, traced['se'], W * H * 4, 'the reference\'s standard error').reduce((s, v, i) => (i % 4 === 1 ? s + v : s), 0) / (W * H);
    console.log(`${AC[5]} ΔE2000 under 2.5 on ${near} of ${sky} sky pixels, SSIM ${alike}, ${SAMPLES} samples a pixel, mean green standard error ${spread}`);
    expect(sky, 'the sky\'s fog fills over half the frame').toBeGreaterThan((W * H) / 2);
    expect(near / sky, `${near} of ${sky} sky pixels are under ΔE2000 2.5`).toBeGreaterThanOrEqual(0.95);
    expect(alike, 'SSIM over the shafts').toBeGreaterThan(0.95);
    expect(mediaOf(obj(drawn['volumes'], 'the live volumes')['media'], 'mist', 'live').hash, 'live and reference read one medium').toBe(mediaOf(reference!['media'], 'mist', 'the reference').hash);
  }, TIMEOUT);
});
