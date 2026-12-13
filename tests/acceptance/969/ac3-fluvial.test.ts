import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, checkFailures, encodeGray16, erode, runTool } from './helpers.ts';

const STRIP = encodeGray16({ width: 101, height: 1, values: Uint16Array.from({ length: 101 }, (_, i) => Math.round((65535 * i) / 100)) });
const PARAMS = {
  range: [0, 1], spacing: 10, outlets: [[0, 0]],
  fluvial: { k: 1e-4, m: 0.5, uplift: 0.001, dt: 5000, steps: 1_000_000, tolerance: 1e-6 }, thermal: 'none', droplets: 'none',
};
const HEADWATER = Array.from({ length: 100 }, (_, k) => 10 / Math.sqrt(k + 1)).reduce((a, b) => a + b, 0);

describe(`${AC[3]} the implicit stream-power step on a strip settles to its worked profile`, () => {
  it(`${AC[3]} a 101-cell strip at 10 m settles to slope 1 ÷ √k at the cell draining k cells within 1%, its headwater 185.9 m within 1%`, async () => {
    const e = await erode(PARAMS, STRIP);
    expect(e.receipt.size, 'the strip is 101 × 1 samples').toEqual([101, 1]);
    const stage = e.receipt.stages.find((s) => s.stage === 'fluvial');
    expect(stage && [stage.stop, stage.max_change <= 1e-6], `the fluvial stage stops converged, no height changing more than 1e-6 m in its last step: ${JSON.stringify(e.receipt.stages)}`).toEqual(['converged', true]);
    expect(e.heights[0], 'the outlet is held at 0 m').toBe(0);
    const off: string[] = [];
    for (let c = 1; c <= 100; c++) {
      const k = 101 - c;
      const slope = (e.heights[c]! - e.heights[c - 1]!) / 10;
      if (Math.abs(slope - 1 / Math.sqrt(k)) > 0.01 / Math.sqrt(k)) off.push(`cell [${c}, 0] drains ${k} cells at slope ${slope}, not 1 ÷ √${k} = ${1 / Math.sqrt(k)}`);
      if (Math.abs(e.drainage.area[c]! - 100 * k) > 1e-6) off.push(`cell [${c}, 0] drains ${e.drainage.area[c]} m², not ${100 * k} m²`);
    }
    expect(off.slice(0, 10), 'each cell settles to slope 1 ÷ √k within 1%').toEqual([]);
    expect(Math.abs(e.heights[100]! - HEADWATER), `the headwater stands ${e.heights[100]} m, within 1% of ${HEADWATER} m`).toBeLessThanOrEqual(0.01 * HEADWATER);
    expect(await checkFailures(PARAMS, STRIP, e.ran), "the kind's output checks pass").toEqual([]);
  }, TIMEOUT);

  it(`${AC[3]} planted fluvial_explicit_step diverges at the same dt and fails naming the first cell that passes 1 km`, async () => {
    const ran = await runTool(PARAMS, STRIP, { plant: 'fluvial_explicit_step' });
    const failures = await checkFailures(PARAMS, STRIP, ran);
    const naming = failures.filter((f) => /1 km/.test(f) && [...f.matchAll(/\[(\d+), 0\]/g)].some((m) => Number(m[1]) >= 1 && Number(m[1]) <= 100));
    expect(naming, `the run fails naming a strip cell [c, 0] as the first to pass 1 km: ${JSON.stringify(failures)}`).not.toEqual([]);
  }, TIMEOUT);
});
