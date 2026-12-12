import { expect, test } from 'vitest';
import { BUILD_TIMEOUT_MS, deepGpu, outsideNames, requireMetalMac, runCalls, show } from './helpers.ts';

const FRAMES = 40;
const GAP_NS = 1_000_000;

function runOf(frameNs: (k: number) => number): number[][] {
  return Array.from({ length: FRAMES }, (_, k) => [k * GAP_NS, k * GAP_NS + frameNs(k)]);
}
function recordedGraph(name: string, estimateNs: number, frameNs: (k: number) => number): Record<string, unknown> {
  return { name, stages: 1, estimate_ns: estimateNs, runs: Array.from({ length: 5 }, () => runOf(frameNs)) };
}
const oneSlowFrame = (k: number): number => (k === 17 ? 100_000 : 100);

test('#429.b460869b a calibration run whose every estimate is within 25% of its measured p95 passes and ships composed graphs, and one estimate outside fails it, names that graph and holds composed graphs', async () => {
  requireMetalMac();
  const bin = await deepGpu();
  const near = recordedGraph('fixture.near@1', 110, oneSlowFrame);
  const far = recordedGraph('fixture.far@1', 100, () => 200);
  const [passing, failing] = runCalls(bin, [], [
    { call: 'calibrate', recorded: [near] },
    { call: 'calibrate', recorded: [near, far] },
  ]) as [Record<string, any>, Record<string, any>];
  expect(passing.result, `estimate 110 against a p95 of 100 (one slow frame in forty) is within 25%: ${show(passing)}`).toBe('PASS');
  expect(passing.composed, 'a passing run ships composed graphs').toBe('ships');
  expect(outsideNames(passing)).toEqual([]);
  expect(failing.result, `estimate 100 against a p95 of 200 is outside 25%: ${show(failing)}`).toBe('FAIL');
  expect(failing.composed, 'a release whose calibration run fails ships no composed graph').toBe('held');
  expect(outsideNames(failing), 'the failing run names the graph outside the bound, and only it').toEqual(['fixture.far@1']);
}, BUILD_TIMEOUT_MS + 600_000);
