import { describe, expect, it } from 'vitest';
import { AC, PENUMBRA_ROW, TIMEOUT, drawsOnBase, f32Of, num, numbersIn, obj, penumbraFixture, readPenumbra, relationOf, requireMetal, useBinary, useDir } from './helpers.ts';

const bin = useBinary();
const dir = useDir();

describe('#2217 criterion 1: a soft shadow shows no steps', () => {
  it(`${AC[1]}: across the penumbra the ground takes at least 16 distinct values between 10% and 90% of the lit value, and its 9-pixel running mean never darkens toward the lit side by more than 2% of the lit value`, () => {
    requireMetal();
    const out = dir();
    const f = penumbraFixture(true);
    const call = drawsOnBase(bin(), out, f);
    const h = relationOf(bin(), out, f, call);
    const reading = readPenumbra(f32Of(out, h, f, 'ground', 'linear', 'penumbra'), PENUMBRA_ROW);
    expect(reading.lit, 'the row reaches the lit ground').toBeGreaterThan(0);
    expect(reading.shadowEnd, 'the row starts in the shadow').toBeLessThan(0.1 * reading.lit);
    expect(reading.between, 'distinct values between 10% and 90% of the lit value').toBeGreaterThanOrEqual(16);
    expect(reading.darkening, `the 9-pixel running mean darkens toward the lit side at column ${reading.darkeningAt}`).toBeLessThanOrEqual(0.02 * reading.lit);
    expect(num(h.reply['row'], 'row'), 'the lane reads the frame\'s middle row').toBe(PENUMBRA_ROW);
    expect(h.result, `the lane holds penumbra: ${h.reason}`).toBe('PASS');
  }, TIMEOUT);

  it(`${AC[1]}: a planted filter of 4 fixed taps takes 5 values and fails, naming the count`, () => {
    requireMetal();
    const out = dir();
    const f = penumbraFixture(true);
    const h = relationOf(bin(), out, f, drawsOnBase(bin(), out, f), 'penumbra_four_fixed_taps');
    const reading = readPenumbra(f32Of(out, h, f, 'ground', 'linear', 'penumbra under the planted filter'), PENUMBRA_ROW);
    expect(reading.values, 'the row takes 5 values under 4 fixed taps').toBe(5);
    expect(reading.between, 'distinct values between 10% and 90% of the lit value').toBeLessThan(16);
    expect(num(h.reply['values'], 'values'), 'the lane counts the row\'s values').toBe(5);
    expect(h.result, 'the lane fails penumbra on the planted filter').toBe('FAIL');
    expect(h.reason, 'the reason names the relation').toContain('penumbra');
    expect(numbersIn(h.reason), `the reason names the count: ${h.reason}`).toContain(5);
    expect(obj(h.first ?? undefined, 'first')['target'], 'first names the target it read').toBe('linear');
  }, TIMEOUT);
});
