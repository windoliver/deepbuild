import { describe, it } from 'vitest';
import {
  EXPAND_LIMIT_MS, PRESENTS_PER_RUN, RECIPES, TEST_TIMEOUT, example, expandReading, gate, judge, timedRuns, useFolders, usePinnedLoad, useRelease,
} from './helpers.ts';

usePinnedLoad();
const show = useRelease('deep-show');
const folder = useFolders();

describe('#142.3a4bcf6d expanding the largest explain@1 example at check', () => {
  it('#142.3a4bcf6d the largest explain@1 example expands in under 20 ms at check on a fit reference Mac, judged by judgeLimit on each run\'s idle cores beside a planted load above the cores', async (ctx) => {
    const all = RECIPES.map(example);
    console.log(`#142.3a4bcf6d example sizes, compact JSON bytes: ${all.map((e) => `${e.recipe} ${e.bytes}`).join(', ')}`);
    const largest = all.reduce((a, b) => (b.bytes > a.bytes ? b : a));
    const label = `expanding explain.${largest.recipe}'s example (${largest.bytes} bytes, the largest), the largest timing.expand_ms.${largest.instance} of ${PRESENTS_PER_RUN} checks in one fresh deep-show process per run`;
    if (!(await gate(ctx, label))) return;
    const bin = show();
    const timed = await timedRuns(label, () => expandReading(bin, largest, folder()), (ms) => `${ms.toFixed(3)} ms`);
    await judge(ctx, label, [{ what: 'expansion ms', limit: EXPAND_LIMIT_MS, runs: timed.readings }], timed);
  }, TEST_TIMEOUT); // deadline: one release build of deep-show queued behind the build slot, then six runs of twenty checks
});
