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

  it(`${ID} the measure sees the operator's own work: the same pass over a showpiece's 1280 x 800 at full resolution reads more GPU time than over the data view's 640 x 360 at half`, () => {
    const [small, large] = runGpu(bins.gpu(), scratch(), [liveCall(scratch(), dataView(), 150, 'data-view-small'), liveCall(scratch(), showpiece(), 150, 'showpiece-large')]);
    const half = p50(operatorPassMs(framesOf(small!, 'the data view').slice(WARM_UP_FRAMES), 'tint', 'the data view\'s half-resolution pass'));
    const full = p50(operatorPassMs(framesOf(large!, 'the showpiece').slice(WARM_UP_FRAMES), 'tint', 'the showpiece\'s full-resolution pass'));
    console.log(`${ID} p50 GPU time of the tint: data view at half resolution ${half.toFixed(4)} ms, showpiece at full resolution ${full.toFixed(4)} ms`);
    expect(full, `the pass over about 17 times the pixels (${full.toFixed(4)} ms) reads more than the small one (${half.toFixed(4)} ms)`).toBeGreaterThan(half * 1.5);
  }, 7_200_000);
});
