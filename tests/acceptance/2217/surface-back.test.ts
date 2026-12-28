import { describe, expect, it } from 'vitest';
import {
  AC, PLATE_AWAY, PLATE_TOWARD, STEP16_SHARE, TIMEOUT, drawsOnBase, f32Of, itemsOf, num, numbersIn, obj, readPlate, relationOf, requireMetal, shown, str,
  surfaceBackFixture, useBinary, useDir, type Fixture, type Held, type PlateReading,
} from './helpers.ts';

const bin = useBinary();
const dir = useDir();

function platesOf(out: string, f: Fixture, h: Held, side: string): Record<string, PlateReading> {
  const what = `surface-back, side ${side}`;
  const items = itemsOf(out, h, side, what);
  const exposed = f32Of(out, h, f, side, 'exposed', what);
  return { [PLATE_AWAY]: readPlate(exposed, items, PLATE_AWAY), [PLATE_TOWARD]: readPlate(exposed, items, PLATE_TOWARD) };
}

describe('#2217 criterion 2: an area light never lights the back of a surface', () => {
  it(`${AC[2]}: the plate that faces away reads 0 at the look's exposure and at 10 EV more, its region's largest pixel included, and its twin reads above 0`, () => {
    requireMetal();
    const out = dir();
    const f = surfaceBackFixture(100);
    const h = relationOf(bin(), out, f, drawsOnBase(bin(), out, f));
    for (const side of ['look', 'raised']) {
      const plates = platesOf(out, f, h, side);
      expect(plates[PLATE_AWAY]!.pixels, `${side}: the plate that faces away covers at least 500 pixels`).toBeGreaterThanOrEqual(500);
      expect(plates[PLATE_TOWARD]!.pixels, `${side}: its twin covers at least 500 pixels`).toBeGreaterThanOrEqual(500);
      expect(plates[PLATE_AWAY]!.largest, `${side}: the largest pixel of the plate that faces away`).toBe(0);
      expect(plates[PLATE_TOWARD]!.largest, `${side}: the largest pixel of its twin`).toBeGreaterThan(0);
    }
    expect(h.result, `the lane holds surface-back: ${h.reason}`).toBe('PASS');
  }, TIMEOUT);

  it(`${AC[2]}: a planted light that skips the clip at the surface's horizon lights the plate's back at the raised exposure and fails, naming the plate and the value`, () => {
    requireMetal();
    const out = dir();
    const f = surfaceBackFixture(100);
    const h = relationOf(bin(), out, f, drawsOnBase(bin(), out, f), 'area_light_skips_horizon_clip');
    const lit = platesOf(out, f, h, 'raised')[PLATE_AWAY]!.largest;
    expect(lit, 'the planted light lights the back of the plate that faces away at the raised exposure').toBeGreaterThan(0);
    expect(h.result, 'the lane fails surface-back on the planted light').toBe('FAIL');
    const first = obj(h.first ?? undefined, 'first');
    expect(str(first['item'], 'first.item'), 'first names the plate').toBe(PLATE_AWAY);
    expect(str(first['side'], 'first.side'), 'first names the raised exposure').toBe('raised');
    expect(Math.abs(num(first['value'], 'first.value') - lit), `first.value ${shown(first['value'])} is the plate's largest pixel at the raised exposure, ${lit}`).toBeLessThanOrEqual(STEP16_SHARE * lit);
    expect(h.reason, 'the reason names the relation').toContain('surface-back');
    expect(h.reason, 'the reason names the plate').toContain(PLATE_AWAY);
    expect(numbersIn(h.reason).some((n) => Math.abs(n - lit) <= STEP16_SHARE * lit), `the reason names the value ${lit}: ${h.reason}`).toBe(true);
  }, TIMEOUT);
});
