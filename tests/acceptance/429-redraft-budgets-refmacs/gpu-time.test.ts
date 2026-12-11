import { describe, expect, it } from 'vitest';
import {
  DATA_VIEW_LIMIT_MS, ID, SHOWPIECE_LIMIT_MS, TIMED_FRAMES, WARM_UP_FRAMES, benchmarkFixture, fiveReadingsAfterWarmUp, framesOf, judgeOnReferenceMac, liveCall, operatorPassMs,
  p50, p95, runGpu, tintOperator, useBinaries, useScratch, withOperator, type JsonObject,
} from './helpers.ts';

const bins = useBinaries();
const scratch = useScratch();

const dataView = (): JsonObject => withOperator(benchmarkFixture('data_view'), 'tint', tintOperator('half'));
const showpiece = (): JsonObject => withOperator(benchmarkFixture('showpiece'), 'tint', tintOperator('full'));

function operatorP95(doc: JsonObject, name: string): number {
  const [reply] = runGpu(bins.gpu(), scratch(), [liveCall(scratch(), doc, WARM_UP_FRAMES + TIMED_FRAMES, name)]);
  const frames = framesOf(reply!, name).slice(WARM_UP_FRAMES);
  expect(frames.length, `${name} draws ${TIMED_FRAMES} frames after its warm-up`).toBe(TIMED_FRAMES);
  return p95(operatorPassMs(frames, 'tint', name));
}

describe(`${ID} a composed operator's GPU time stays within its class, from the data view's 0.5 ms up to a showpiece's 4 ms`, () => {
  it(`${ID} the measure: a composed pass in the data view runs a pass of its own in every frame, timed by the GPU's timestamps`, () => {
    const [reply] = runGpu(bins.gpu(), scratch(), [liveCall(scratch(), dataView(), 60, 'data-view-measure')]);
    const frames = framesOf(reply!, 'the data view with a composed pass');
    const ms = operatorPassMs(frames, 'tint', 'the data view with a composed pass');
    expect(ms.length, 'every frame times the operator').toBe(60);
    expect(ms.every((t) => t > 0), 'the operator takes GPU time in every frame').toBe(true);
  }, 7_200_000);

  it(`${ID} a composed pass at half resolution in the data view stays within 0.5 ms of GPU time, the p95 of 300 frames in five runs on a reference Mac`, async () => {
    bins.gpu();
    const readings = await fiveReadingsAfterWarmUp(() => operatorP95(dataView(), 'data-view'), true);
    await judgeOnReferenceMac(`${ID} composed pass GPU time, data view (ms)`, DATA_VIEW_LIMIT_MS, readings);
  }, 7_200_000);

  it(`${ID} a composed pass at full resolution in a showpiece stays within 4 ms of GPU time, the p95 of 300 frames in five runs on a reference Mac`, async () => {
    bins.gpu();
    const readings = await fiveReadingsAfterWarmUp(() => operatorP95(showpiece(), 'showpiece'), true);
    await judgeOnReferenceMac(`${ID} composed pass GPU time, showpiece (ms)`, SHOWPIECE_LIMIT_MS, readings);
  }, 7_200_000);

  it(`${ID} the measure sees the operator's own work: the same pass at full resolution, sixteen times a quarter-resolution one's pixels, reads more GPU time in the same frames`, () => {
    const doc = withOperator(withOperator(benchmarkFixture('showpiece'), 'tint', tintOperator('quarter')), 'wide', { ...tintOperator('full'), order: 'a1' });
    const [reply] = runGpu(bins.gpu(), scratch(), [liveCall(scratch(), doc, 150, 'showpiece-two-sizes')]);
    const frames = framesOf(reply!, 'the showpiece with two passes').slice(WARM_UP_FRAMES);
    const quarter = p50(operatorPassMs(frames, 'tint', 'the quarter-resolution pass'));
    const full = p50(operatorPassMs(frames, 'wide', 'the full-resolution pass'));
    console.log(`${ID} p50 GPU time: quarter resolution ${quarter.toFixed(4)} ms, full resolution ${full.toFixed(4)} ms`);
    expect(full, `the full-resolution pass (${full.toFixed(4)} ms) reads more than the quarter-resolution one (${quarter.toFixed(4)} ms)`).toBeGreaterThan(quarter * 1.5);
  }, 7_200_000);
});
