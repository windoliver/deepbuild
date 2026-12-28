import { describe, expect, it } from 'vitest';
import {
  FIGURE_GPU_MS, SHIPPED_COSTS, TAG, costsPricingPuffsAtAlmostNothing, failsNaming, figureScene, framePercentile, none,
  onlyPassAddedByThePlant, rankedByEstimateAlone, rankingFailures, readFrameCost, savesMsOf, useDeepShow, useScratch,
} from './helpers.ts';

const deepShow = useDeepShow();
const scratch = useScratch();

describe(`${TAG} frame_cost ranks the planted pass first and prices what removing it saves`, () => {
  it(`${TAG} on a figure over its class from a pass shading every pixel eight times, the first row is that pass and its saves_ms is within 25% of the frame's measured drop without it`, () => {
    const planted = readFrameCost(deepShow(), SHIPPED_COSTS, scratch(), figureScene(true), 'frame_cost of the figure with the planted puffs');
    const unplanted = readFrameCost(deepShow(), SHIPPED_COSTS, scratch(), figureScene(false), 'frame_cost of the figure without them');
    const pass = onlyPassAddedByThePlant(planted, unplanted);
    const over = framePercentile(planted, 'gpu_ms', 'p95');
    expect(over, `the planted figure's frame GPU p95 is over the figure class's ${FIGURE_GPU_MS} ms`).toBeGreaterThan(FIGURE_GPU_MS);
    none(rankingFailures(planted, pass), 'the read of the planted figure is ranked by measured GPU time with the planted pass first');
    const drop = framePercentile(planted, 'gpu_ms', 'p50') - framePercentile(unplanted, 'gpu_ms', 'p50');
    const saves = savesMsOf(planted, pass);
    console.log(`${TAG}: ${pass} saves_ms ${saves}; measured frame GPU p50 drop ${drop} ms; planted frame p95 ${over} ms`);
    expect(drop, 'removing the planted pass lowers the measured frame GPU time').toBeGreaterThan(0);
    expect(Math.abs(saves - drop), `${pass}'s saves_ms ${saves} is within 25% of the measured drop ${drop} ms`).toBeLessThanOrEqual(0.25 * drop);
  });

  it(`${TAG} twin: a read ranked by saves_ms alone, where the coefficients price the planted pass at almost nothing, fails naming the planted pass, and the real read on that fixture holds`, () => {
    const costs = costsPricingPuffsAtAlmostNothing(scratch());
    const planted = readFrameCost(deepShow(), costs, scratch(), figureScene(true), 'frame_cost of the planted figure under coefficients that underprice the puffs');
    const unplanted = readFrameCost(deepShow(), costs, scratch(), figureScene(false), 'frame_cost of the figure without them under the same coefficients');
    const pass = onlyPassAddedByThePlant(planted, unplanted);
    none(rankingFailures(planted, pass), 'the real read, ranked by measured GPU time, holds where the estimate disagrees');
    failsNaming(rankingFailures(rankedByEstimateAlone(planted), pass), [pass], 'the planted read ranked by the estimate alone');
  });
});
