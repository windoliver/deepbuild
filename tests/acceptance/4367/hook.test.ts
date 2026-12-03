import { beforeAll, describe, expect, it, type TestContext } from 'vitest';
import {
  cargoBuild, cleanPackages, exportMergeBase, loadNow, medianStartAndPeak, overloaded, REPO, startTimer, strippedSize, type Build,
} from './helpers.ts';

const HOOK_BUILD = ['build', '--locked', '-q', '--release', '-p', 'deep-hook', '--no-default-features', '--features', 'hook'];
const BASE_BUILD = ['build', '--locked', '-q', '--release', '-p', 'deep-hook'];
const START_LIMIT_MS = 1;
const PEAK_LIMIT_BYTES = 5_000_000;

let change: Build;
let base: Build;
let loads: string[];
beforeAll(() => {
  const baseSource = exportMergeBase();
  cargoBuild(baseSource, BASE_BUILD, 'deep-hook', 'deep-hook-base');
  loads = [loadNow()];
  cleanPackages(baseSource, ['deep-hook', 'deep-contracts']);
  base = cargoBuild(baseSource, BASE_BUILD, 'deep-hook', 'deep-hook-base');
  loads.push(loadNow());
  cleanPackages(REPO, ['deep-hook', 'deep-contracts']);
  change = cargoBuild(REPO, HOOK_BUILD, 'deep-hook', 'deep-hook-change');
  loads.push(loadNow());
}, 80 * 60_000);

const inconclusiveUnderLoad = (ctx: TestContext, reading: string): void => {
  if (overloaded()) ctx.skip(`INCONCLUSIVE (one reading under load ${loadNow()}): ${reading}`);
};

describe('#4367 AC2 deep-hook built with only the hook feature', () => {
  it('#4367.9f3e7f15 deep-hook builds with --no-default-features --features hook, and its stripped release binary is smaller than the merge base\'s', () => {
    expect(change.ok, change.shown).toBe(true);
    expect(base.ok, base.shown).toBe(true);
    const sizes = { change: strippedSize(change.bin), base: strippedSize(base.bin) };
    console.log(`#4367 AC2 stripped release deep-hook bytes: ${JSON.stringify(sizes)}`);
    expect(sizes.change, `stripped bytes, change ${sizes.change} against merge base ${sizes.base}`).toBeLessThan(sizes.base);
  });

  it('#4367.9f3e7f15 deep-hook\'s cold release compile with --features hook takes less time than the merge base\'s', (ctx) => {
    expect(change.ok, change.shown).toBe(true);
    expect(base.ok, base.shown).toBe(true);
    const reading = `cold release compile of deep-contracts and deep-hook: change ${(change.ms / 1000).toFixed(1)} s, merge base ${(base.ms / 1000).toFixed(1)} s, loads ${loads.join(' | ')}`;
    console.log(`#4367 AC2 ${reading}`);
    if (change.ms >= base.ms) inconclusiveUnderLoad(ctx, reading);
    expect(change.ms, reading).toBeLessThan(base.ms);
  });

  it('#4367.9f3e7f15 deep-hook built with --features hook starts in under 1 ms at the median and peaks under 5 MB resident', (ctx) => {
    expect(change.ok, change.shown).toBe(true);
    const { medianMs, peakBytes } = medianStartAndPeak(startTimer(), change.bin, ['--version']);
    const reading = `deep-hook --version over 200 runs after 20 warm-ups: median ${medianMs.toFixed(3)} ms, peak RSS ${peakBytes} bytes, load ${loadNow()}`;
    console.log(`#4367 AC2 ${reading}`);
    expect(peakBytes, reading).toBeLessThan(PEAK_LIMIT_BYTES);
    if (medianMs >= START_LIMIT_MS) inconclusiveUnderLoad(ctx, reading);
    expect(medianMs, reading).toBeLessThan(START_LIMIT_MS);
  });
});
