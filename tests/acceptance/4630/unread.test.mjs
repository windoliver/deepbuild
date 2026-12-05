import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  REFERENCE_FINGERPRINT, STUB_PIXELS, UNDER_LINE,
  frameBudgetCall, gpuLimitOf, runOne, showpiece, stubbedReadings, useBuild, useOut,
} from './helpers.mjs';

const build = useBuild();
const out = useOut();
const ID = '#4630.786ffdd7';
const READER_PLANT = 'reader_zero_when_unread';
const LONG = { timeout: 1_800_000 };
const LISTING_FAILED = 'the GPU clients listing could not be made';

function unreadRunProblems(planted) {
  const shares = [UNDER_LINE, { unread: LISTING_FAILED }, UNDER_LINE, UNDER_LINE, UNDER_LINE];
  const call = frameBudgetCall({
    doc: showpiece(out(), STUB_PIXELS), pixels: STUB_PIXELS,
    stub_meter: { frames: [{ from: 0, gpu_ms: 3 }] },
    stub_environment: REFERENCE_FINGERPRINT,
    stub_others: stubbedReadings(shares),
  });
  const reply = runOne(build.run(), out(), call, { noop: true, planted });
  const what = `3 ms frames with run 2's reading failed${planted ? ` under --planted ${planted}` : ''}`;
  const gpu = gpuLimitOf(reply, what);
  const problems = [];
  if (gpu.verdict === 'PASS' || reply.verdict === 'PASS') problems.push(`${what}: PASS, with run 2's GPU others unread`);
  if (gpu.verdict !== 'INCONCLUSIVE') problems.push(`${what}: the GPU limit reads ${gpu.verdict}, not INCONCLUSIVE`);
  if (gpu.runs[1].gpu_others !== null) problems.push(`${what}: run 2's gpu_others reads ${gpu.runs[1].gpu_others}, not null`);
  const unread = gpu.others.unread.map((u) => u.run);
  if (JSON.stringify(unread) !== JSON.stringify([2])) problems.push(`${what}: the runs whose GPU others weren't read are ${JSON.stringify(unread)}, not run 2 alone`);
  return problems;
}

describe(`${ID} a reading of the GPU's other users that fails`, () => {
  it(`${ID} with run 2's reading made to fail, the check reads INCONCLUSIVE and says run 2's GPU others weren't read`, LONG, () => {
    assert.deepEqual(unreadRunProblems(), []);
  });

  it(`${ID} a planted reader answering 0 when it can't read passes the shared run and fails this criterion`, LONG, () => {
    const problems = unreadRunProblems(READER_PLANT);
    assert.ok(problems.some((p) => p.includes('PASS, with run 2')), `--planted ${READER_PLANT} passes: ${JSON.stringify(problems)}`);
  });
});
