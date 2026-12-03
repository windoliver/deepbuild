import { describe, expect, it } from 'vitest';
import {
  AC, FILMS, LABEL, MEMORY_LIMIT, REFERENCE, RUNS, TIMEOUT, blocked, budgetCall, budgetOf, docFile, film, flatMeter, inconclusive, loadProblem,
  mergeBase, referenceMacProblem, runGpu, runGpuMeasured, show, useBuilds, useTemp, type Budget, type JsonObject,
} from './helpers.ts';

const { bin, base } = useBuilds();
const temp = useTemp();

const mb = (bytes: number): string => `${(bytes / 1e6).toFixed(1)} MB`;
const gpuLine = (b: Budget): string => `GPU p95s ${b.gpu.runs.map((r) => r.p95_ms).join(', ')} ms against ${b.gpu.limit_ms} ms (${b.gpu.verdict})`;

describe(`${AC[3]} on the reference Mac, compared with the merge base, each film plays within the canvas GPU budget and under 300 MB`, () => {
  for (const name of FILMS) {
    it(`${AC[3]} ${LABEL[name]}: the frame budget's five runs PASS the GPU limit of its class and the run peaks under 300 MB, beside the merge base's reading`, async () => {
      const f = film(name);
      const doc = docFile(temp(), f);
      const before = loadProblem();
      const now = await runGpuMeasured(bin('deep-gpu'), [budgetCall(f, doc)], `${f.label}: the frame budget`);
      const after = loadProblem();
      if (now.replies[0]!['code'] === 'no_device') blocked(`no GPU device for the frame budget here: ${show(now.replies[0]!)}`);
      const b = budgetOf(now.replies[0]!, `${f.label}: the frame budget`);
      const sha = mergeBase();
      const then = await runGpuMeasured(base('deep-gpu'), [budgetCall(f, doc)], `${f.label}: the frame budget at the merge base ${sha.slice(0, 12)}`);
      const baseLine = then.replies[0]!['verdict'] === undefined ? `the merge base answers ${show(then.replies[0]!, 300)}` : gpuLine(budgetOf(then.replies[0]!, `${f.label} at the merge base`));
      const compared = `${f.label}: ${gpuLine(b)}, peak ${mb(now.peakBytes)}; merge base ${sha.slice(0, 12)}: ${baseLine}, peak ${mb(then.peakBytes)}`;
      console.log(`${AC[3]} ${compared}`);
      expect(now.peakBytes, `${f.label}: the run peaks under 300 MB: ${compared}`).toBeLessThan(MEMORY_LIMIT);
      const off = await referenceMacProblem(true);
      if (b.gpu.verdict === 'FAIL') expect.fail(`the GPU limit FAILs ${f.label}: ${compared}`);
      if (b.gpu.verdict === 'PASS' && off) expect.fail(`the GPU limit reads PASS off the reference Mac's environment (${off}): ${compared}`);
      if (b.gpu.verdict === 'BLOCKED') blocked(`the GPU limit is BLOCKED on ${f.label}: ${show(now.replies[0]!, 2000)}`);
      if (b.gpu.verdict === 'INCONCLUSIVE') inconclusive(`the GPU limit reads INCONCLUSIVE on ${f.label} (${off ?? 'its five runs neither all within nor all over'}): ${compared}`);
      expect(b.gpu.runs.length, `${f.label}: the GPU limit carries its five runs`).toBe(RUNS);
      const loaded = before ?? after;
      if (loaded) inconclusive(`${f.label} plays within its budget (${compared}), but ${loaded}, and a loaded run counts neither way`);
    }, TIMEOUT);

    it(`${AC[3]} ${LABEL[name]}: its over-budget twin, every frame read at 100 ms of GPU by the test meter under the reference Mac's fingerprint, FAILs naming the GPU limit`, () => {
      const f = film(name);
      const doc = docFile(temp(), f);
      const [reply] = runGpu(bin('deep-gpu test-meter'), [budgetCall(f, doc, { stub_meter: flatMeter(100), stub_environment: REFERENCE as unknown as JsonObject })], `${f.label}: the over-budget twin`, { noop: true });
      const b = budgetOf(reply!, `${f.label}: the over-budget twin`);
      expect(b.gpu.verdict, `the GPU limit is the fault named: ${gpuLine(b)}`).toBe('FAIL');
      expect(b.gpu.runs.map((r) => r.p95_ms), `each of the five runs' GPU p95 is the 100 ms read`).toEqual(Array(RUNS).fill(100));
    }, TIMEOUT);
  }
});
