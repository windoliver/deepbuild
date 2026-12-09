import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runHarness } from './harness.mjs';
import { nearestRank } from './judge.mjs';

const REFERENCE_MACS = ['Mac15,7', 'Mac15,12', 'Mac17,10', 'Mac18,1'];

const patchesOf = (output, what) => {
  const rows = (output.calls ?? []).filter((c) => c.kind === 'patch');
  if (rows.length !== 15) throw Error(`BLOCKED: ${what} holds ${rows.length} patch rows, not 15`);
  return rows;
};
const answerMs = (row) => row.repliedMs - row.arrivedMs;
const machineOf = (output) => `${output.machine?.model} (${output.machine?.cpus} cores), one-minute load ${output.load?.start?.[0]} at its start and ${output.load?.end?.[0]} at its end`;
const loaded = (output) => [output.load?.start?.[0], output.load?.end?.[0]].some((load) => !(typeof load === 'number' && load < output.machine?.cpus));

test('#3828.868d4794 with the planted slow render-back in flight on one document, 15 other sessions\' patches on their own documents answer at p95 within twice their p95 with no slow call', { timeout: 18 * 60_000 }, async () => {
  const quiet = await runHarness(['--sessions', '15', '--patches'], 'the harness\'s 15 patches with no slow call');
  const slow = await runHarness(['--sessions', '15', '--patches', '--slow'], 'the harness\'s 15 patches with the slow render-back');
  const planted = (slow.calls ?? []).find((c) => c.planted === true && c.kind === 'render_back_3d');
  if (!planted) throw Error('BLOCKED: the --slow run holds no planted render_back_3d row');
  const [withSlow, without] = [patchesOf(slow, 'the --slow run'), patchesOf(quiet, 'the run with no slow call')];
  if (!(planted.repliedMs > Math.min(...withSlow.map((r) => r.arrivedMs)))) throw Error(`INCONCLUSIVE: the slow render-back was answered at ${planted.repliedMs}, before the first patch arrived at ${Math.min(...withSlow.map((r) => r.arrivedMs))}, so no patch was answered with it in flight`);
  const [p95Slow, p95Quiet] = [nearestRank(withSlow.map(answerMs), 0.95), nearestRank(without.map(answerMs), 0.95)];
  const reading = `the patches' p95 from arrival to answer is ${Math.round(p95Slow)} ms with the slow render-back (${Math.round(answerMs(planted))} ms itself) in flight and ${Math.round(p95Quiet)} ms with none, ${(p95Slow / p95Quiet).toFixed(2)} times; with the slow call on ${machineOf(slow)}, with none on ${machineOf(quiet)}`;
  const reference = [slow, quiet].every((o) => REFERENCE_MACS.includes(o.machine?.model));
  if (!reference || loaded(slow) || loaded(quiet)) throw Error(`INCONCLUSIVE: a reading, not on a reference Mac at rest: ${reading}`);
  assert.ok(p95Slow <= 2 * p95Quiet, reading);
});
