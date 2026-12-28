import { describe, expect, it } from 'vitest';
import { CELL, HEART, HEART_LEGEND, HEART_LONE, HEART_OPAQUE_BOX, PALETTE, countsInReadLegend } from './fixtures.ts';
import { AC, TIMEOUT, answered, canvasCore, framesOf, nonZero, putEvidence, readsOnCore, runRows, show, useTemp, type Json, type ReadPlant } from './helpers.ts';

const temp = useTemp();

async function heartReadings(planted?: ReadPlant): Promise<Json> {
  const ev = temp();
  const [heart] = framesOf(runRows({ palette: PALETTE, cell: CELL, legend: HEART_LEGEND, frames: [HEART] }), 1, 'the heart');
  const [reply] = readsOnCore(await canvasCore(), ev, [{ of: putEvidence(ev, heart!), frame: 0, palette: PALETTE }], planted);
  return (answered(reply!, `the heart${planted ? ` read by the planted ${planted}` : ''}`)['readings'] ?? {}) as Json;
}

describe(`${AC[5]} readings beside the rows`, () => {
  it(`${AC[5]} on the heart the colors counts sum to 256 and are each character's count, opaque_box is [${HEART_OPAQUE_BOX.join(', ')}], and lone is ${HEART_LONE}, the highlight pixel at (4, 3)`, async () => {
    const r = await heartReadings();
    const colors = (r['colors'] ?? {}) as Record<string, number>;
    expect(Object.values(colors).reduce((a, n) => a + n, 0), `the colors counts sum to 256: ${show(colors)}`).toBe(256);
    expect(nonZero(colors), "each legend character's count of pixels").toEqual(countsInReadLegend(HEART, HEART_LEGEND));
    expect(r['opaque_box'], 'the box of the opaque pixels, [x, y, w, h]').toEqual(HEART_OPAQUE_BOX);
    expect(r['lone'], `opaque pixels with no neighbor of their own color above, below, left or right: ${show(r)}`).toBe(HEART_LONE);
  }, TIMEOUT);

  it(`${AC[5]} planted pixels_lone_diagonal counts the highlight's diagonal neighbor and returns lone 0 on the heart`, async () => {
    const r = await heartReadings('pixels_lone_diagonal');
    expect(r['lone'], `the planted read's lone: ${show(r)}`).toBe(0);
  }, TIMEOUT);
});
