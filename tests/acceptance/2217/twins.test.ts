import { describe, expect, it } from 'vitest';
import {
  AC, PENUMBRA_ROW, PLATE_AWAY, PLATE_TOWARD, TIMEOUT, blurRampFixture, drawsOnBase, f32Of, itemsOf, num, numbersIn, penumbraFixture, readPenumbra,
  readPlate, readRamp, relationOf, requireMetal, surfaceBackFixture, useBinary, useDir,
} from './helpers.ts';

const bin = useBinary();
const dir = useDir();

describe('#2217 criterion 4: the twins', () => {
  it(`${AC[4]}: with soft shadows off the penumbra takes 2 values and the criterion doesn't apply`, () => {
    requireMetal();
    const out = dir();
    const f = penumbraFixture(false);
    const h = relationOf(bin(), out, f, drawsOnBase(bin(), out, f));
    const reading = readPenumbra(f32Of(out, h, f, 'ground', 'linear', 'penumbra with soft shadows off'), PENUMBRA_ROW);
    expect(reading.shadowEnd, 'the row starts in the shadow').toBeLessThan(0.1 * reading.lit);
    expect(h.result, `the lane doesn't judge a shadow with no penumbra: ${h.reason}`).toBe('BLOCKED');
    expect(num(h.reply['values'], 'values'), 'the lane counts the values this file counts').toBe(reading.values);
    expect(numbersIn(h.reason), `the reason names the count: ${h.reason}`).toContain(reading.values);
    expect(reading.values, 'the row takes 2 values').toBe(2);
  }, TIMEOUT);

  it(`${AC[4]}: with the light switched off both plates read 0 at both exposures`, () => {
    requireMetal();
    const out = dir();
    const f = surfaceBackFixture(0);
    const h = relationOf(bin(), out, f, drawsOnBase(bin(), out, f));
    for (const side of ['look', 'raised']) {
      const items = itemsOf(out, h, side, `surface-back with the light off, side ${side}`);
      const exposed = f32Of(out, h, f, side, 'exposed', `surface-back with the light off, side ${side}`);
      for (const plate of [PLATE_AWAY, PLATE_TOWARD]) {
        const reading = readPlate(exposed, items, plate);
        expect(reading.pixels, `${side}: ${plate} covers at least 500 pixels`).toBeGreaterThanOrEqual(500);
        expect(reading.largest, `${side}: ${plate}'s largest pixel`).toBe(0);
      }
    }
    expect(h.result, `the lane doesn't judge plates no light reaches: ${h.reason}`).toBe('BLOCKED');
    expect(h.reason, 'the reason names the twin that reads 0').toContain(PLATE_TOWARD);
  }, TIMEOUT);

  it(`${AC[4]}: with the pane's roughness constant every column's width is the same within 1%`, () => {
    requireMetal();
    const out = dir();
    const f = blurRampFixture(false);
    const h = relationOf(bin(), out, f, drawsOnBase(bin(), out, f));
    const { widths } = readRamp(f32Of(out, h, f, 'pane', 'linear', 'blur-ramp at a constant roughness'));
    expect(widths.length, 'every column keeps its edge').toBe(512);
    const widest = Math.max(...widths); const narrowest = Math.min(...widths);
    expect(widest - narrowest, `the widths run from ${narrowest} to ${widest} px`).toBeLessThanOrEqual(0.01 * widest);
    expect(h.result, `the lane holds blur-ramp at a constant roughness: ${h.reason}`).toBe('PASS');
  }, TIMEOUT);
});
