import { describe, expect, it } from 'vitest';
import { AC, GROUND, TIMEOUT, rgbOf, replica, shadowFindings, shadowFixture, useBuild } from './helpers.ts';

const bin = useBuild('replica');

describe(`AC1 ${AC[1]} a rounded shape's shadow against its analytic reference`, () => {
  it(`AC1 ${AC[1]} the card's shadow under the key lamp is within one code value of its analytic reference at every judged ground pixel`, () => {
    const fx = shadowFixture(false);
    const drawn = replica(bin(), fx);
    const { findings, pixels, want } = shadowFindings(drawn.pngs[0]!, fx, null, 20);
    let darkest = 255; const values = new Set<number>();
    for (const [x, y] of pixels) { const v = Math.round(want(x, y)[0]!); values.add(v); darkest = Math.min(darkest, v); }
    expect(GROUND[0] - darkest, 'the reference shadow darkens the ground by at least 24 code values somewhere').toBeGreaterThanOrEqual(24);
    expect(values.size, 'the reference has a soft edge: at least 16 distinct values').toBeGreaterThanOrEqual(16);
    console.log(`AC1 ${AC[1]} shadow report: ${pixels.length} ground pixels judged against the reference, ${findings.length === 0 ? 'none' : `${findings.length}+`} off by more than one code value${findings.length ? `; first: ${findings[0]}` : ''}`);
    expect(findings, 'ground pixels more than one code value off the analytic shadow').toEqual([]);
  }, TIMEOUT);

  it(`AC1 ${AC[1]} a planted blurred-bitmap shadow (DEEP_CHROME_PLANT=blurred_bitmap_shadow) fails the same check, naming the pixel`, () => {
    const fx = shadowFixture(false);
    const drawn = replica(bin(), fx, { plant: 'blurred_bitmap_shadow' });
    const png = drawn.pngs[0]!;
    let darkest = 255;
    for (let y = 0; y < png.height; y++) for (let x = 0; x < png.width; x++) darkest = Math.min(darkest, rgbOf(png, x, y)[0]);
    expect(GROUND[0] - darkest, 'the planted program draws a shadow: the ground darkens by at least 16 code values somewhere').toBeGreaterThanOrEqual(16);
    const { findings } = shadowFindings(png, fx, null);
    expect(findings.length, 'the planted blurred bitmap fails the analytic reference').toBeGreaterThan(0);
    expect(findings[0], 'the first finding names the pixel').toMatch(/^pixel \(\d+, \d+\): got \[/);
  }, TIMEOUT);
});
