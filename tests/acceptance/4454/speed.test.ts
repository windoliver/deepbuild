import { describe, expect, it } from 'vitest';
import { AC, changeProbe, gridPictures, judgeLimit, loadNow, machine, mergeBaseProbe, probe, unblocked } from './helpers.ts';

function benchMs(binary: string, list: string, store: string, what: string): number {
  const report = unblocked(probe(binary, 'bench', list, store), what);
  expect(report['pictures'], `${what}: decoded every picture`).toBe(1000);
  expect(report['levels'], `${what}: levels 0 to 10 of each`).toBe(11_000);
  return report['ms'] as number;
}

describe(`${AC[1]} deep-images decodes and builds the 1,000-tile grid's full mip pyramids at least 2x faster p50 than the merge base on the reference Mac`, () => {
  it(`${AC[1]} after a warm-up of each side, five paired runs: each run's change time is judged against half the merge base's median, as the design judges a limit`, (ctx) => {
    const { list, store } = gridPictures();
    const change = changeProbe();
    const base = mergeBaseProbe();
    benchMs(base, list, store, 'the merge base, warm-up');
    benchMs(change, list, store, 'the change, warm-up');
    const baseRuns: number[] = [], changeRuns: number[] = [], loads: { start: number; end: number }[] = [];
    for (let run = 0; run < 5; run++) {
      const start = loadNow();
      const order = run % 2 === 0 ? ['base', 'change'] : ['change', 'base'];
      for (const side of order) {
        if (side === 'base') baseRuns.push(benchMs(base, list, store, `the merge base, run ${run + 1}`));
        else changeRuns.push(benchMs(change, list, store, `the change, run ${run + 1}`));
      }
      loads.push({ start, end: loadNow() });
    }
    const baseP50 = [...baseRuns].sort((a, b) => a - b)[2]!;
    const limit = baseP50 / 2;
    const verdict = judgeLimit(limit, changeRuns, machine(), loads);
    console.log(`${AC[1]}: merge base ${baseRuns.map((x) => x.toFixed(0)).join(', ')} ms (p50 ${baseP50.toFixed(0)}); change ${changeRuns.map((x) => x.toFixed(0)).join(', ')} ms; limit ${limit.toFixed(0)} ms; ${JSON.stringify(verdict)}`);
    expect(['PASS', 'INCONCLUSIVE'], `the change against half the merge base's p50: ${JSON.stringify(verdict)}`).toContain(verdict.status);
    if (verdict.status === 'INCONCLUSIVE') ctx.skip(`INCONCLUSIVE (reading only): ${verdict.reason}`);
  }, 7_200_000);
});
