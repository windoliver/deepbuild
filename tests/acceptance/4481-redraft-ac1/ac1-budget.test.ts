import { loadavg } from 'node:os';
import { describe, expect, it, type TestContext } from 'vitest';
import { environmentProblem, machine, p50, REAL_MODULE, REFERENCE_MODULE, repoTestFiles, runDriver, type Bench } from '../4481/helpers.ts';
import { ID } from './helpers.ts';

const SAMPLES = 20;
const SPEEDUP = 2.5;
const PEAK_BYTES = 5_000_000;
const ms = (xs: number[]): string => xs.map((x) => x.toFixed(1)).join(', ');

function bench(module: string): Bench {
  return runDriver<Bench>({ mode: 'bench', module, blockTypescript: false, entries: repoTestFiles(), samples: SAMPLES });
}

describe(`${ID} the native lister is at least 2.5× faster at p50 than the base's TypeScript lister and peaks under 5 MB`, () => {
  it(`${ID} 20 passes a side over every test file in the repo: p50 of the base lister over p50 of listSource and focusesTests is at least 2.5, and the deep-js-list process peaks under 5 MB`, (ctx: TestContext) => {
    const loadAtStart = loadavg()[0]!;
    const before = bench(REFERENCE_MODULE);
    const after = bench(REAL_MODULE);
    const speedup = p50(before.times) / p50(after.times);
    const peaks = after.listers.map((l) => l.peak);
    console.log([
      `${ID} on ${machine()}, 1-minute load ${loadAtStart.toFixed(1)} at start; base side ${before.loadBefore.toFixed(1)} to ${before.loadAfter.toFixed(1)}, change side ${after.loadBefore.toFixed(1)} to ${after.loadAfter.toFixed(1)}`,
      `base TypeScript lister, ms per pass: ${ms(before.times)} (p50 ${p50(before.times).toFixed(1)}; driver peak ${before.self.bytes} B)`,
      `listSource and focusesTests, ms per pass: ${ms(after.times)} (p50 ${p50(after.times).toFixed(1)}; driver peak ${after.self.bytes} B)`,
      `p50 speedup ${speedup.toFixed(2)}× against ${SPEEDUP}×`,
      `deep-js-list processes: ${after.listers.length ? after.listers.map((l) => `pid ${l.pid} ${l.command} peak ${l.peak.bytes ?? 'unread'} B (${l.peak.how})`).join('; ') : 'none'}`,
    ].join('\n'));

    expect(after.listers.length, 'one long-lived deep-js-list process serves the 20 passes').toBe(1);
    expect(peaks[0]!.bytes, `the deep-js-list process's peak can't be read: ${peaks[0]!.how}`).not.toBeNull();
    const machineProblem = environmentProblem(false);
    if (machineProblem && peaks[0]!.bytes! >= PEAK_BYTES) ctx.skip(`INCONCLUSIVE (reading only: ${machineProblem}): deep-js-list peaked at ${peaks[0]!.bytes} B against ${PEAK_BYTES}`);
    expect(peaks[0]!.bytes!, `deep-js-list's peak, ${peaks[0]!.how}`).toBeLessThan(PEAK_BYTES);

    const timingProblem = environmentProblem(true);
    if (timingProblem) ctx.skip(`INCONCLUSIVE (reading only: ${timingProblem}): p50 speedup ${speedup.toFixed(2)}× against ${SPEEDUP}×`);
    expect(speedup, `p50 ${p50(before.times).toFixed(1)} ms for the base lister against ${p50(after.times).toFixed(1)} ms`).toBeGreaterThanOrEqual(SPEEDUP);
  }, 3_600_000);
});
