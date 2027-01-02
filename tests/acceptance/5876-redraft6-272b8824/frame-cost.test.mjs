import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { CLASS, CLASS_GPU_MS, DEPTH, SIZE, TAG, TEST_MS, costsPricingTheParticlesPassAtAlmostNothing, figureDocument, firstRowFailures, frameCostRead, overItsClassOnlyWithThePlant, rankedByEstimateAlone, releaseShow, savesFailures, thePassOnlyTheRunWithThePlantHas, workFolder } from './helpers.mjs';

const work = workFolder();
after(() => work.remove());

test(`${TAG} a ${SIZE.join(' x ')} ${CLASS} whose frame is over its ${CLASS_GPU_MS} ms GPU limit only because one planted pass shades every pixel ${DEPTH} times: the frame_cost read's first row is that pass, and its saves_ms is within 25% of the whole frame's measured GPU drop once the pass is removed`, { timeout: TEST_MS }, () => {
  const show = releaseShow();
  const withPlant = frameCostRead(show, work.dir, figureDocument({ planted: true, box: false }), null, 'the figure with the plant');
  const withoutPlant = frameCostRead(show, work.dir, figureDocument({ planted: false, box: false }), null, 'the figure without the plant');
  const plant = thePassOnlyTheRunWithThePlantHas(withPlant, withoutPlant);
  const drop = overItsClassOnlyWithThePlant(withPlant, withoutPlant);
  console.log(`rows with the plant: ${JSON.stringify(withPlant.rows.slice(0, 8))}`);
  assert.deepEqual([...firstRowFailures(withPlant, plant), ...savesFailures(withPlant, plant, drop)], []);
});

test(`${TAG} the planted twin: on the same figure with a 1 cm box, read with a cost model that prices the planted pass at almost nothing so the estimate and the measurement disagree, a read ranked by the estimate alone fails, naming the row it puts first`, { timeout: TEST_MS }, () => {
  const show = releaseShow();
  const costs = costsPricingTheParticlesPassAtAlmostNothing(work.dir);
  const withPlant = frameCostRead(show, work.dir, figureDocument({ planted: true, box: true }), costs, 'the twin figure with the plant');
  const withoutPlant = frameCostRead(show, work.dir, figureDocument({ planted: false, box: true }), costs, 'the twin figure without the plant');
  const plant = thePassOnlyTheRunWithThePlantHas(withPlant, withoutPlant);
  overItsClassOnlyWithThePlant(withPlant, withoutPlant);
  assert.deepEqual(firstRowFailures(withPlant, plant), [], 'the read itself, ranked by measured time, puts the planted pass first');
  const planted = rankedByEstimateAlone(withPlant);
  const first = planted.rows[0];
  console.log(`rows ranked by the estimate alone: ${JSON.stringify(planted.rows.slice(0, 8))}`);
  assert.notEqual(first.id, plant, `the fixture: the estimate ranks another row above the planted pass ${plant}`);
  const failures = firstRowFailures(planted, plant);
  assert.equal(failures.length, 1, 'the read ranked by the estimate alone fails');
  assert.ok(failures[0].includes(`${first.kind} ${first.id}`), `its failure names the row it puts first, ${first.kind} ${first.id}: ${failures[0]}`);
});
