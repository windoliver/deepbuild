import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  OVER_LINE, REFERENCE_FINGERPRINT, RUNS, SHOWPIECE_GPU_MS, STUB_PIXELS, UNDER_LINE,
  frameBudgetCall, gpuLimitOf, runOne, sharesOf, showpiece, stubbedReadings, useBuild, useOut,
} from './helpers.mjs';

const build = useBuild();
const out = useOut();
const OVER_ID = '#4630.fe82f4f1';
const WITHIN_ID = '#4630.c9396ebc';
const JUDGE_PLANT = 'judge_ignores_gpu_others';
const LONG = { timeout: 1_800_000 };

function judged(gpuMs, shares, planted) {
  const call = frameBudgetCall({
    doc: showpiece(out(), STUB_PIXELS), pixels: STUB_PIXELS,
    stub_meter: { frames: [{ from: 0, gpu_ms: gpuMs }] },
    stub_environment: REFERENCE_FINGERPRINT,
    stub_others: stubbedReadings(shares),
  });
  const reply = runOne(build.run(), out(), call, { noop: true, planted });
  const what = `${gpuMs} ms frames with gpu_others ${JSON.stringify(shares)}${planted ? ` under --planted ${planted}` : ''}`;
  return { reply, gpu: gpuLimitOf(reply, what), what };
}

function overAtSharedProblems(planted) {
  const { reply, gpu, what } = judged(14, Array(RUNS).fill(OVER_LINE), planted);
  const problems = [];
  if (gpu.verdict !== 'INCONCLUSIVE') problems.push(`${what}: the GPU limit reads ${gpu.verdict}, not INCONCLUSIVE`);
  if (reply.verdict !== 'INCONCLUSIVE') problems.push(`${what}: the check reads ${reply.verdict}, not INCONCLUSIVE`);
  const named = gpu.others.shared.map((s) => [s.run, s.gpu_others]);
  const expected = Array.from({ length: RUNS }, (_, i) => [i + 1, OVER_LINE]);
  if (JSON.stringify(named) !== JSON.stringify(expected)) problems.push(`${what}: the shared runs named are ${JSON.stringify(named)}, not each run at its share ${JSON.stringify(expected)}`);
  return problems;
}

function withinOneSharedProblems(planted) {
  const shares = [UNDER_LINE, UNDER_LINE, OVER_LINE, UNDER_LINE, UNDER_LINE];
  const { reply, gpu, what } = judged(3, shares, planted);
  const problems = [];
  if (gpu.verdict === 'PASS' || reply.verdict === 'PASS') problems.push(`${what}: PASS, with run 3 at ${OVER_LINE}`);
  if (gpu.verdict !== 'INCONCLUSIVE') problems.push(`${what}: the GPU limit reads ${gpu.verdict}, not INCONCLUSIVE`);
  const named = gpu.others.shared.map((s) => [s.run, s.gpu_others]);
  if (JSON.stringify(named) !== JSON.stringify([[3, OVER_LINE]])) problems.push(`${what}: the shared runs named are ${JSON.stringify(named)}, not run 3 alone at ${OVER_LINE}`);
  return problems;
}

describe(`${OVER_ID} five runs over the limit, each with gpu_others 0.30`, () => {
  it(`${OVER_ID} five runs over the ${SHOWPIECE_GPU_MS} ms limit by more than the margin, each at gpu_others 0.30, read INCONCLUSIVE naming each run's share`, LONG, () => {
    assert.deepEqual(overAtSharedProblems(), []);
  });

  it(`${OVER_ID} the same five runs at gpu_others 0.01 read FAIL`, LONG, () => {
    const { reply, gpu, what } = judged(14, Array(RUNS).fill(UNDER_LINE));
    assert.deepEqual(sharesOf(gpu), Array(RUNS).fill(UNDER_LINE), `${what}: each run carries its share`);
    assert.equal(gpu.verdict, 'FAIL', `${what}: the GPU limit`);
    assert.equal(reply.verdict, 'FAIL', `${what}: the check`);
    assert.deepEqual(gpu.others.shared, [], `${what}: no run is over the line`);
  });

  it(`${OVER_ID} a planted judge that never reads gpu_others answers FAIL and fails this criterion`, LONG, () => {
    const problems = overAtSharedProblems(JUDGE_PLANT);
    assert.ok(problems.some((p) => p.includes('reads FAIL')), `--planted ${JUDGE_PLANT} answers FAIL: ${JSON.stringify(problems)}`);
  });
});

describe(`${WITHIN_ID} five runs within the limit, one of them at gpu_others 0.30`, () => {
  it(`${WITHIN_ID} five runs within the limit with run 3 at 0.30 read INCONCLUSIVE naming run 3, never PASS; at 0.01 each they pass`, LONG, () => {
    assert.deepEqual(withinOneSharedProblems(), []);
    const { reply, gpu, what } = judged(3, Array(RUNS).fill(UNDER_LINE));
    assert.equal(gpu.verdict, 'PASS', `${what}: the GPU limit`);
    assert.equal(reply.verdict, 'PASS', `${what}: the check`);
  });

  it(`${WITHIN_ID} a planted judge that never reads gpu_others answers PASS and fails this criterion`, LONG, () => {
    const problems = withinOneSharedProblems(JUDGE_PLANT);
    assert.ok(problems.some((p) => p.includes('PASS, with run 3')), `--planted ${JUDGE_PLANT} answers PASS: ${JSON.stringify(problems)}`);
  });
});
