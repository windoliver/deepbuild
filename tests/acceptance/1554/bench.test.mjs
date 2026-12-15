import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { TEN_M, isCount, macOnly, median, percent, perfLane, regionOf, said, verdicts } from './helpers.mjs';

const TASKS = [
  { id: 'region-more', base: {}, current: { iterations: Math.ceil(TEN_M * 1.01) } },
  { id: 'region-worker', base: {}, current: { worker: true } },
  { id: 'region-missing', base: { reader: 'missing' }, current: {} },
  { id: 'region-zero', base: { reader: 'zero' }, current: {} },
];
let lane;
before(() => {
  if (process.platform === 'darwin') lane = perfLane(TASKS);
});

test('#1554.4fdf7c73 1% more work in a 10M region inside a Node bench reads FAIL against the merge base, where the whole-process judge on the same runs reads PASS', { timeout: 1_800_000 }, (t) => {
  macOnly();
  const region = regionOf(lane, 'region-more');
  assert.equal(region.pairs?.length, 20, `20 rounds of the region:\n${said(lane, 'region-more')}`);
  const bases = region.pairs.map(({ base }) => base);
  const rise = median(region.pairs.map(({ current, base }) => current / base - 1));
  t.diagnostic(`merge-base region median ${median(bases)}, paired median rise ${percent(rise)}, whole process ${lane.line('region-more').instructions?.status}`);
  assert.ok(bases.every(isCount) && median(bases) > 9_000_000 && median(bases) < 11_000_000, `the merge base's region counts are about 10M:\n${said(lane, 'region-more')}`);
  assert.equal(region.status, 'FAIL', `the region's 1% more work:\n${said(lane, 'region-more')}`);
  assert.ok(verdicts(lane, 'region-more').includes('FAIL'), `perf reads it FAIL:\n${said(lane, 'region-more')}`);
  assert.equal(lane.line('region-more').instructions?.status, 'PASS', `the whole-process judge on the same runs:\n${said(lane, 'region-more')}`);
  t.diagnostic(`load average ${lane.before.load.toFixed(1)} before and ${lane.after.load.toFixed(1)} after, on ${lane.before.cores} cores`);
});

test('#1554.4afd93db a planted change that moves the region\'s work to a worker never reads PASS, and perf\'s report gives thread and process counts side by side', { timeout: 1_800_000 }, (t) => {
  macOnly();
  const id = 'region-worker';
  const region = regionOf(lane, id);
  const line = lane.line(id);
  assert.ok(['FAIL', 'INCONCLUSIVE'].includes(region.status), `work moved to a worker:\n${said(lane, id)}`);
  assert.ok(verdicts(lane, id).some((status) => ['FAIL', 'INCONCLUSIVE'].includes(status)), `perf doesn't read it PASS:\n${said(lane, id)}`);
  assert.equal(region.pairs?.length, 20, `the thread's counts, one pair a round:\n${said(lane, id)}`);
  assert.equal(region.process?.length, 20, `the process's counts, one pair a round, beside them:\n${said(lane, id)}`);
  for (let round = 0; round < 20; round++) {
    const thread = region.pairs[round], whole = region.process[round];
    assert.deepEqual(whole, { current: line.current.instructions[round], base: line.base.instructions[round] }, `round ${round}: the process's counts are the round's whole runs:\n${said(lane, id)}`);
    for (const side of ['current', 'base']) {
      assert.ok(isCount(thread[side]) && isCount(whole[side]) && thread[side] < whole[side], `round ${round}, ${side}: thread ${thread[side]} beside process ${whole[side]}`);
    }
  }
  t.diagnostic(`thread medians ${median(region.pairs.map(({ current }) => current))} against ${median(region.pairs.map(({ base }) => base))}; process ${median(region.process.map(({ current }) => current))} against ${median(region.process.map(({ base }) => base))}; read ${region.status}`);
});

test('#1554.a7178304 with the reader missing, the budget reads INCONCLUSIVE', { timeout: 1_800_000 }, () => {
  macOnly();
  const region = regionOf(lane, 'region-missing');
  assert.equal(region.status, 'INCONCLUSIVE', said(lane, 'region-missing'));
  assert.ok(verdicts(lane, 'region-missing').includes('INCONCLUSIVE'), `perf reads it INCONCLUSIVE:\n${said(lane, 'region-missing')}`);
  assert.doesNotMatch(lane.result.stdout, /^PASS perf/m);
});

test('#1554.a7178304 a reader that returns 0 fails: the budget never reads PASS', { timeout: 1_800_000 }, () => {
  macOnly();
  const region = regionOf(lane, 'region-zero');
  assert.ok(['INCONCLUSIVE', 'FAIL'].includes(region.status), said(lane, 'region-zero'));
  assert.ok(verdicts(lane, 'region-zero').some((status) => ['FAIL', 'INCONCLUSIVE'].includes(status)), `perf doesn't read it PASS:\n${said(lane, 'region-zero')}`);
});
