import { describe, expect, it } from 'vitest';
import {
  CRITERIA, DOC, PLANES, TIMEOUT, binOf, disagreeingScene, escaped, estimateOrderDiffers, failsNaming, frameCost, inconclusiveFailures,
  measuredRankFailures, measuredRead, none, onReferenceMac, overdrawScene, readAfterShows, useBuilds, useTemp,
} from './helpers.ts';

const ID = CRITERIA[1];
const OFF_REFERENCE = /reference Mac/i;
useBuilds(['show']);
const temp = useTemp();

describe(`${ID} the planted pass that shades every pixel eight times reads first`, () => {
  it(`${ID} the first row is the planted pass and its saves_ms is within 25% of the measured drop once it is removed`, () => {
    const ev = temp();
    const [withPlanes] = readAfterShows(binOf('show'), ev, DOC(1), [overdrawScene(true)], [frameCost(DOC(1))], 'the eight planes');
    const [without] = readAfterShows(binOf('show'), ev, DOC(2), [overdrawScene(false)], [frameCost(DOC(2))], 'the planes removed');
    if (!onReferenceMac()) {
      none(inconclusiveFailures(withPlanes, OFF_REFERENCE), 'off the reference Mac, the read of the eight planes');
      none(inconclusiveFailures(without, OFF_REFERENCE), 'off the reference Mac, the read with the planes removed');
      return;
    }
    const full = measuredRead(withPlanes, 'the eight planes');
    const bare = measuredRead(without, 'the planes removed');
    const barePasses = new Set(bare.rows.filter((r) => r.kind === 'pass').map((r) => r.id));
    const planted = full.rows.filter((r) => r.kind === 'pass' && !barePasses.has(r.id));
    expect(planted.map((r) => r.id), 'exactly one pass runs only while the planes are there').toHaveLength(1);
    expect(full.rows[0], `the first row is the planted pass ${planted[0]!.id}`).toMatchObject({ kind: 'pass', id: planted[0]!.id });
    const drop = full.frame.gpu.p50 - bare.frame.gpu.p50;
    expect(drop, 'removing the planes lowers the frame\'s measured GPU time').toBeGreaterThan(0);
    expect(Math.abs(full.rows[0]!.saves_ms - drop), `saves_ms ${full.rows[0]!.saves_ms} ms is within 25% of the measured drop ${drop} ms`).toBeLessThanOrEqual(0.25 * drop);
    expect(full.rows.filter((r) => r.kind === 'item').some((r) => PLANES.includes(r.id)), 'under the pass, the read names the planes it charges most').toBe(true);
  }, TIMEOUT);

  it(`${ID} a planted read that ranks by the estimate alone fails on a fixture whose estimate and measurement disagree, naming the row`, () => {
    const ev = temp();
    const [honest] = readAfterShows(binOf('show'), ev, DOC(3), [disagreeingScene()], [frameCost(DOC(3))], 'the disagreeing fixture');
    const [planted] = readAfterShows(binOf('show'), ev, DOC(4), [disagreeingScene()], [frameCost(DOC(4))], 'the disagreeing fixture', 'frame_cost_ranks_by_estimate');
    if (!onReferenceMac()) {
      none(inconclusiveFailures(honest, OFF_REFERENCE), 'off the reference Mac, the honest read');
      none(inconclusiveFailures(planted, OFF_REFERENCE), 'off the reference Mac, the planted read');
      return;
    }
    const read = measuredRead(honest, 'the disagreeing fixture');
    expect(estimateOrderDiffers(read.rows), 'the fixture\'s estimate and measurement rank its rows differently').toBe(true);
    none(measuredRankFailures(read.rows), 'the honest read ranks by measured time');
    const wrong = measuredRead(planted, 'the planted read');
    const failures = measuredRankFailures(wrong.rows);
    const named = wrong.rows.slice(1).filter((r, i) => r.cpu_ms + r.gpu_ms > wrong.rows[i]!.cpu_ms + wrong.rows[i]!.gpu_ms).map((r) => r.id);
    failsNaming(failures, named.slice(0, 1).map((id) => new RegExp(`row ${escaped(id)} `)), 'the read ranked by the estimate alone');
  }, TIMEOUT);
});
