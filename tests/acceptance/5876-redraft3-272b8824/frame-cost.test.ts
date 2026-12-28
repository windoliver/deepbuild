import { describe, expect, it } from 'vitest';
import {
  AC, CLASS, CLASS_GPU_MS, PLANTED, brief, costsWithGeometryOverpriced, failsNaming, frameCostRead, frameGpuMs, measuredOnTheReferenceMac, none,
  passIds, rankingByMeasuredTimeFailures, rowsOf, savesMs, sceneWithEightFullFrameRipples, useReleaseDeepShow, useScratch,
} from './helpers.ts';

const deepShow = useReleaseDeepShow();
const scratch = useScratch();

describe(`${AC} deep_query frame_cost ranks the planted full-frame pass first by measured time`, () => {
  it(`${AC} on a ${CLASS} scene that eight full-frame wave fields of one pass put over its class, the read's first row is that pass and its saves_ms is within 25% of the frame's measured drop without it`, () => {
    const withPlant = frameCostRead(deepShow(), scratch(), sceneWithEightFullFrameRipples(true));
    const without = frameCostRead(deepShow(), scratch(), sceneWithEightFullFrameRipples(false));
    measuredOnTheReferenceMac(withPlant.read, 'the read with the plant');
    measuredOnTheReferenceMac(without.read, 'the read without the plant');
    const before = new Set(passIds(without.read));
    const added = passIds(withPlant.read).filter((id) => !before.has(id));
    console.log(`${AC} passes without the plant ${brief([...before])}; with it ${brief(passIds(withPlant.read))}`);
    expect(added, 'exactly one pass is in the read with the plant and gone without it').toHaveLength(1);
    const plant = added[0]!;
    const p95With = frameGpuMs(withPlant.read, 'p95');
    const p95Without = frameGpuMs(without.read, 'p95');
    console.log(`${AC} frame GPU p95 with the plant ${p95With} ms, without ${p95Without} ms, the class's ${CLASS_GPU_MS} ms`);
    expect(p95With, `the frame with the plant is over the ${CLASS} class's ${CLASS_GPU_MS} ms`).toBeGreaterThan(CLASS_GPU_MS);
    expect(p95Without, `the frame without the plant is within the ${CLASS} class's ${CLASS_GPU_MS} ms`).toBeLessThanOrEqual(CLASS_GPU_MS);
    const first = rowsOf(withPlant.read)[0];
    expect(first?.['id'], `the read's first row is the planted pass: ${brief(rowsOf(withPlant.read).slice(0, 4))}`).toBe(plant);
    none(rankingByMeasuredTimeFailures(withPlant.read), 'the read with the plant ranks its rows by measured time');
    const drop = frameGpuMs(withPlant.read, 'p50') - frameGpuMs(without.read, 'p50');
    const saves = savesMs(first!);
    console.log(`${AC} ${plant}: saves_ms ${saves}, the frame's measured p50 drop ${drop} ms`);
    expect(Math.abs(saves - drop), `${plant}'s saves_ms ${saves} is within 25% of the measured drop ${drop} ms`).toBeLessThanOrEqual(0.25 * Math.abs(drop));
  }, 7_200_000);

  it(`${AC} with the geometry pass overpriced so the estimate and the measurement disagree, the read ranks by measured time and a planted read that ranks by the estimate alone fails, naming its first row`, () => {
    const costs = costsWithGeometryOverpriced(scratch());
    const real = frameCostRead(deepShow(), scratch(), sceneWithEightFullFrameRipples(true), { costs });
    measuredOnTheReferenceMac(real.read, 'the read under the overpriced geometry');
    none(rankingByMeasuredTimeFailures(real.read), 'the read under the overpriced geometry ranks its rows by measured time');
    const planted = frameCostRead(deepShow(), scratch(), sceneWithEightFullFrameRipples(true), { costs, planted: PLANTED });
    measuredOnTheReferenceMac(planted.read, 'the planted read');
    const first = rowsOf(planted.read)[0];
    console.log(`${AC} real first rows ${brief(rowsOf(real.read).slice(0, 3))}; planted first rows ${brief(rowsOf(planted.read).slice(0, 3))}`);
    expect(first?.['id'], `the planted read has a first row: ${brief(planted.read, 1200)}`).toBeTruthy();
    expect(first?.['id'], 'the estimate puts another row first than the measurement').not.toBe(rowsOf(real.read)[0]?.['id']);
    failsNaming(rankingByMeasuredTimeFailures(planted.read), String(first!['id']), 'the planted read that ranks by the estimate alone');
  }, 7_200_000);
});
