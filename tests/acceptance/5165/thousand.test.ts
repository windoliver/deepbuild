import { availableParallelism, loadavg } from 'node:os';
import { test } from 'vitest';
import { ACCENTED, approveMatching, MIN, must, mustFail, named, openShop, passOf, plantListed, proof, quoted, rowOf, type Line, type World } from './helpers.ts';

const COUNT = 1000;
const BUDGET_MS = 60_000;
const RECORDING = Array.from({ length: COUNT }, (_, i) => (i === COUNT / 2 ? { request: ACCENTED, answer: 'creme-brulee' } : { request: `Item ${i} on the Shelf`, answer: `item-${i}-on-the-shelf` }));
const PLANT = 'difference-compares-by-model';

async function judgeNoModelCall(w: World, run: Line): Promise<void> {
  const jobs = (await w.events()).filter((e) => e.kind === 'job.recorded' && e.data.kind === 'difference').map((e) => String(e.data.job));
  must(jobs.length === 0 && run.differences.job === null, `comparing a recording submitted a headless job, ${[...new Set([...jobs, String(run.differences.job)])].join(', ')}, which calls a model`);
}

async function readComparison(w: World, run: Line): Promise<{ ms: number; load: number; cores: number; status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' }> {
  const events = await w.events();
  const of = (kind: string) => events.find((e) => e.kind === kind && e.data.run === run.differences.run && e.data.check === 'differences');
  const [started, finished] = [of('run.started'), of('run.finished')];
  must(started !== undefined && finished !== undefined, `the comparison is one run whose check is differences, ${run.differences.run}, with a run.started and a run.finished: ${JSON.stringify({ started: started?.data ?? null, finished: finished?.data ?? null })}`);
  must(run.differences.requests === COUNT && rowOf(run, ACCENTED)?.answer === 'creme-brulee' && (run.differences?.proposed ?? []).length === 1, `the comparison read all ${COUNT} requests and found the planted ${quoted(ACCENTED)} alone: ${JSON.stringify({ requests: run.differences.requests, proposed: run.differences.proposed })}`);
  const [ms, load, cores] = [finished.ts - started.ts, loadavg()[0]!, availableParallelism()];
  const reading = { ms, load, cores, status: ms < BUDGET_MS ? 'PASS' as const : load >= cores ? 'INCONCLUSIVE' as const : 'FAIL' as const };
  proof('the comparison', reading);
  return reading;
}

test(named(6), async () => {
  const shop = await openShop({ recording: RECORDING });
  const run = await passOf(shop.w, await approveMatching(shop, '#100'));
  await judgeNoModelCall(shop.w, run);
  const { ms, load, cores, status } = await readComparison(shop.w, run);

  must(plantListed(PLANT), `packages/hub/src/plant.ts lists no planted hub ${PLANT}`);
  const planted = await openShop({ recording: RECORDING, plant: PLANT });
  const plantedRun = await passOf(planted.w, await approveMatching(planted, '#100'));
  await mustFail(`the planted hub (DEEP_HUB_PLANT=${PLANT})`, () => judgeNoModelCall(planted.w, plantedRun), ['submitted a headless job, run:']);

  must(status === 'PASS', `${status}: comparing ${COUNT} recorded requests took ${ms} ms against under ${BUDGET_MS} ms, at a 1-minute load of ${load.toFixed(1)} on ${cores} cores; this is not a pass`);
}, 150 * MIN);
