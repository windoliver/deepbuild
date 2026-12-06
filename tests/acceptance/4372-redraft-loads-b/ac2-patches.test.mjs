import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { fingerprint, judgeLimit } from '../../../scripts/benchmark.mjs';
import { buildReleaseShow, framesCall, p95, runShow, valuePatchesAndUndos } from './helpers.mjs';

before(() => buildReleaseShow());

function judged(t, verdict, loads, idle) {
  t.diagnostic(JSON.stringify({ ...verdict, loads, idle }));
  assert.notEqual(verdict.status, 'FAIL', verdict.reason);
  assert.notEqual(verdict.status, 'BLOCKED', verdict.reason);
  if (verdict.status === 'INCONCLUSIVE') return t.skip(`INCONCLUSIVE: ${verdict.reason}`);
  assert.equal(verdict.status, 'PASS');
}

function appliedSteps(replies) {
  assert.equal(replies.length, 400);
  replies.forEach((reply, k) => assert.equal(reply.outcome, 'applied', `step ${k + 1} answered ${JSON.stringify(reply).slice(0, 400)}`));
  return replies.map((reply) => reply.timing?.apply_ms);
}

test('AC2 #4372.b49eb497: p95 patch apply over 200 value patches and 200 undos of 10,000 items is under 0.5 ms on the reference Mac', (t) => {
  const runs = [], loads = [], idle = [];
  for (let k = 0; k < 5; k++) {
    const { replies, load, idle: cores } = runShow(valuePatchesAndUndos());
    const times = appliedSteps(replies);
    assert.ok(times.every(Number.isFinite), 'every patch and undo reply carries timing.apply_ms');
    runs.push(p95(times));
    loads.push(load);
    idle.push(cores);
  }
  judged(t, judgeLimit({ limit: 0.5, runs, fingerprint: fingerprint(), loads, idle }), loads, idle);
});

test('AC2 #4372.b49eb497: 200 value patches and 200 undos of 10,000 items grow the peak resident by at most 4 MiB on the reference Mac', (t) => {
  const runs = [], loads = [], idle = [];
  for (let k = 0; k < 5; k++) {
    const loaded = runShow([framesCall(1)]);
    const edited = runShow([framesCall(1), ...valuePatchesAndUndos()]);
    appliedSteps(edited.replies.slice(1));
    runs.push(Math.max(0, edited.peakRss - loaded.peakRss));
    loads.push({ start: loaded.load.start, end: edited.load.end });
    idle.push(Math.min(loaded.idle ?? -1, edited.idle ?? -1));
  }
  judged(t, judgeLimit({ limit: 4 * 2 ** 20, runs, fingerprint: fingerprint(), loads, idle }), loads, idle);
});

test('AC2 #4372.b49eb497: after warm-up a frame of the 10,000-item document makes 0 heap allocations by the counting allocator', () => {
  const { replies } = runShow([framesCall(60)]);
  const frames = replies[0].frames;
  assert.equal(frames.length, 60, JSON.stringify(replies[0]).slice(0, 400));
  const counts = frames.slice(10).map((frame) => frame.allocs);
  assert.deepEqual(counts, Array(50).fill(0));
});
