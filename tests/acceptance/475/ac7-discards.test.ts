import { describe, expect, it } from 'vitest';
import { PLATE, stripesDoc } from './fixtures.ts';
import {
  AC, TIMEOUT, arr, expectLight, failsNaming, fmt, frameAt, framesOf, isObject, linearRed, look, none, obj, patchMean, requireMetal, runWithRays,
  shown, useDir, useGpu, type JsonObject, type Planted,
} from './helpers.ts';
import { pixelOf } from './reference.ts';

const gpu = useGpu();
const dir = useDir();
const FULL = PLATE.rho;
const VIEW = PLATE.view;
const PATCH = 1;

function stripeFailures(planted?: Planted): string[] {
  const out = dir();
  const d = stripesDoc(out, false);
  const call = (rays?: 'off'): JsonObject => ({ call: 'view3d', doc: d.doc, assets: d.assets, look: look(), size: VIEW.size, class: 'export', frames: 1, capture: [0], targets: ['linear'], receipt: true, ...(rays ? { rays } : {}) });
  const [on, off] = runWithRays(gpu(), out, [call(), call('off')], planted);
  expectLight(on!, 'rays', 'the striped plate with rays');
  expectLight(off!, 'without_history', 'the striped plate with rays off');
  const lit = linearRed(out, frameAt(framesOf(on!, 'with rays'), 0, 'with rays'), VIEW.size, 'with rays');
  const mapped = linearRed(out, frameAt(framesOf(off!, 'with rays off'), 0, 'with rays off'), VIEW.size, 'with rays off');
  const failures: string[] = [];
  const read = (x: number, y: number): [number, number] => { const [px, py] = pixelOf(VIEW, x, y); return [patchMean(lit, px, py, PATCH), patchMean(mapped, px, py, PATCH)]; };
  for (const y of PLATE.rows) {
    for (const x of PLATE.stripes) {
      const [r, m] = read(x, y);
      if (!(r <= 0.001 * FULL)) failures.push(`the stripe's centre at x=${fmt(x)} y=${fmt(y)} takes direct sun: ${fmt(r)}, none wanted`);
      if (!(Math.abs(r - m) <= 0.01 * FULL)) failures.push(`at x=${fmt(x)} y=${fmt(y)} rays read ${fmt(r)} and the frame with rays off ${fmt(m)}`);
    }
    for (const x of PLATE.gaps) {
      const [r, m] = read(x, y);
      if (!(Math.abs(r - FULL) <= 0.01 * FULL)) failures.push(`the gap's centre at x=${fmt(x)} y=${fmt(y)} reads ${fmt(r)}, the full sun ${fmt(FULL)} within 1% wanted`);
      if (!(Math.abs(r - m) <= 0.01 * FULL)) failures.push(`at x=${fmt(x)} y=${fmt(y)} rays read ${fmt(r)} and the frame with rays off ${fmt(m)}`);
    }
  }
  return failures;
}

describe(`${AC[7]} rays honor a material operator's discards`, () => {
  it(`${AC[7]} under a sun straight down with rays on, the plate discarding where fract(4 u) < 0.5 casts four stripes 0.125 m wide: no direct sun at their centres, the full sun within 1% between them, as the frame with rays off reads`, () => {
    requireMetal();
    none(stripeFailures(), 'the stripes');
  }, TIMEOUT);

  it(`${AC[7]} a second plate whose discard reads screen_uv keeps its light's shadow map with rays on, and the receipt names that plate and the reason`, () => {
    requireMetal();
    const out = dir();
    const d = stripesDoc(out, true);
    const [reply] = runWithRays(gpu(), out, [{ call: 'view3d', doc: d.doc, assets: d.assets, look: look(), size: VIEW.size, frames: 1, capture: [0], targets: ['final'], receipt: true }]);
    framesOf(reply!, 'the two plates');
    const receipt = obj(reply!['receipt'], 'the two plates: receipt');
    const kept = arr(receipt['maps_kept'], 'the receipt\'s maps_kept').filter(isObject);
    expect(kept.some((k) => k['light'] === 'sun' && k['item'] === 'screen_plate' && k['reason'] === 'discard_if_reads_view'), `the receipt names the sun's map kept for screen_plate, its discard reading a View step: ${shown(receipt)}`).toBe(true);
    expect(kept.some((k) => k['item'] === 'stripe_plate'), `the plate whose discard reads only its uv keeps no map: ${shown(receipt)}`).toBe(false);
  }, TIMEOUT);

  it(`${AC[7]} the planted candidate test that ignores discard_if casts a solid shadow and fails, naming the point`, () => {
    requireMetal();
    failsNaming(stripeFailures('candidate_ignores_discard'), ['the gap\'s centre at x=0.0625 y=0'], 'candidate_ignores_discard');
  }, TIMEOUT);
});
