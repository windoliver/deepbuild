import { CORES, PINNED_LOAD } from './pin-load.mjs';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { budgetsText } from '../../../scripts/budget-tasks.mjs';
import {
  FPS, FRAMES, LOOK, REPO, SAMPLES, SIZE, countKinds, fingerprint, framesOf, judgeLimit, nightCity, readings, referenceVerdict,
  repliesOf, runGpu, timedRun, unsupported, useOut, useRelease, writeJson,
} from './helpers.mjs';

const BUDGET = '#1634.5a35384c';
const release = useRelease();

const FRAME_GPU_MS = 10;
const PASS_GPU_MS = 0.5;
const SCORING_MS = 1;
const LISTS_BYTES = 4_000_000;
const ESTIMATE_OFF = 0.25;

function cityAt(out) {
  const doc = nightCity({ id: 'night-city-1634', orbit: true, switching: false });
  const kinds = countKinds(doc);
  assert.equal(kinds.point, 1024, 'the night city holds 1,024 fill point lamps');
  assert.equal(kinds.spot, 1024, 'the night city holds 1,024 fill spot lamps');
  assert.equal(Math.min(...kinds.ranges), 6, 'the shortest range is 6 m');
  assert.equal(Math.max(...kinds.ranges), 12, 'the longest range is 12 m');
  return writeJson(out, 'night-city', doc);
}

const verdictLine = (name, v) => `${name}: ${v.status} on ${JSON.stringify(v.runs)} against ${v.limit}${v.reason ? ` (${v.reason})` : ''}`;

test(`${BUDGET} the night city of 1,024 fill point and 1,024 fill spot lamps at 1080p stays within the showpiece class's 10 ms of GPU a frame, its cluster pass within 0.5 ms, its CPU scoring within 1 ms a change and its light lists within 4 MB, with the cost model's estimate within 25% of each, on the reference Mac`, {
  // deadline: five timed runs and a warm-up of 300 frames each, past which a hung run fails the test
  timeout: 3_000_000,
}, (t) => {
  const tasks = JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))).tasks ?? [];
  assert.ok(tasks.some((task) => Array.isArray(task?.criteria) && task.criteria.includes(BUDGET)), `a task of benchmarks/budgets.json names ${BUDGET}, so the budget window measures it against the merge base`);
  if (process.platform !== 'darwin') {
    t.skip(`INCONCLUSIVE: the budget is timed on the reference Mac's GPU; this is ${process.platform}`);
    return;
  }
  const early = referenceVerdict(fingerprint());
  if (early.status !== 'PASS') {
    t.skip(`INCONCLUSIVE: this machine can't judge a budget: ${early.reason ?? early.status}`);
    return;
  }
  const bin = release();
  const out = useOut(t);
  const doc = cityAt(out);
  const call = { call: 'view3d', doc, look: LOOK, size: SIZE, frames: FRAMES, fps: FPS, capture: [], targets: [], timings: true };
  const warm = timedRun(bin, out, call);
  const [warmReply] = repliesOf(warm.ran, 1, 'the warm-up run');
  if (unsupported([warmReply])) {
    t.skip('INCONCLUSIVE: deep-gpu reports unsupported_platform for the night city');
    return;
  }
  framesOf(warmReply, FRAMES, 'the warm-up run');
  const runs = [];
  for (let k = 0; k < 5; k++) {
    const run = timedRun(bin, out, call);
    const [reply] = repliesOf(run.ran, 1, `timed run ${k + 1}`);
    runs.push({ ...readings(framesOf(reply, FRAMES, `timed run ${k + 1}`), `timed run ${k + 1}`), load: run.load, idle: run.idle });
  }
  const loads = runs.map((r) => r.load);
  const idle = runs.map((r) => r.idle);
  console.log(`${BUDGET} five runs of the night city: ${JSON.stringify(runs)}; the one-minute load is pinned at ${PINNED_LOAD} on ${CORES} cores`);
  assert.deepEqual(runs.flatMap((r, k) => (r.bytesMost > LISTS_BYTES ? [`run ${k + 1}: ${r.bytesMost} bytes`] : [])), [], `the light lists hold at most 4 MB (${LISTS_BYTES} bytes) in every frame of every run`);
  assert.deepEqual(runs.flatMap((r, k) => (r.bytesOff <= ESTIMATE_OFF ? [] : [`run ${k + 1}: ${(100 * r.bytesOff).toFixed(1)}% off`])), [], "the cost model's estimate of the light lists' bytes lands within 25% of the bytes they hold");
  const budgets = [
    ['the frame\'s GPU time, p95 over its frames, ms', FRAME_GPU_MS, runs.map((r) => r.frameP95)],
    ['the cluster pass\'s GPU time, p95 over its frames, ms', PASS_GPU_MS, runs.map((r) => r.passP95)],
    ['the CPU scoring a change, p95 over its frames, ms', SCORING_MS, runs.map((r) => r.scoringP95)],
    ['the estimate of the frame\'s GPU time, off its measurement', ESTIMATE_OFF, runs.map((r) => r.gpuOff)],
    ['the estimate of the cluster pass\'s GPU time, off its measurement', ESTIMATE_OFF, runs.map((r) => r.passOff)],
    ['the estimate of the CPU scoring, off its measurement', ESTIMATE_OFF, runs.map((r) => r.scoringOff)],
  ];
  const machine = fingerprint();
  const verdicts = budgets.map(([name, limit, values]) => [name, judgeLimit({ limit, runs: values, fingerprint: machine, loads, idle })]);
  for (const [name, v] of verdicts) console.log(`${BUDGET} ${verdictLine(name, v)}`);
  assert.deepEqual(verdicts.filter(([, v]) => v.status === 'FAIL').map(([name, v]) => verdictLine(name, v)), [], 'no budget of the night city fails');
  const fit = referenceVerdict(machine);
  if (fit.status !== 'PASS') {
    t.skip(`INCONCLUSIVE: this machine couldn't judge a budget by the end of the runs: ${fit.reason ?? fit.status}`);
    return;
  }
  if (!idle.every((cores) => typeof cores === 'number' && cores >= 1000)) {
    t.skip(`INCONCLUSIVE: a run left under one core idle or its idle cores weren't read: ${JSON.stringify(idle)} thousandths of a core`);
    return;
  }
  assert.deepEqual(verdicts.map(([name, v]) => `${name}: ${v.status}`), verdicts.map(([name]) => `${name}: PASS`),
    `on a fit reference Mac with every run leaving a core or more idle (${JSON.stringify(idle)}), each budget reads PASS whatever the one-minute load (pinned at ${PINNED_LOAD} on ${CORES} cores):\n${verdicts.map(([name, v]) => verdictLine(name, v)).join('\n')}`);
});

test(`${BUDGET} the night city gives the same pixel hash by seeking and by playing at 10 sampled times`, {
  // deadline: one played orbit and ten seeks, past which a hung process fails the test
  timeout: 1_800_000,
}, (t) => {
  if (process.platform !== 'darwin') {
    t.skip(`INCONCLUSIVE: the pixels are drawn on the reference Mac's GPU; this is ${process.platform}`);
    return;
  }
  const bin = release();
  const out = useOut(t);
  const doc = cityAt(out);
  const base = { call: 'view3d', doc, look: LOOK, size: SIZE, fps: FPS };
  const calls = [{ ...base, frames: FRAMES, capture: SAMPLES }, ...SAMPLES.map((n) => ({ ...base, from: n, frames: 1, capture: [n] }))];
  const replies = repliesOf(runGpu(bin, out, calls), calls.length, 'the played orbit and its ten seeks');
  if (unsupported(replies)) {
    t.skip('INCONCLUSIVE: deep-gpu reports unsupported_platform for the night city');
    return;
  }
  const played = framesOf(replies[0], FRAMES, 'the played orbit');
  const rows = SAMPLES.map((n, k) => {
    const play = played.find((f) => f?.frame === n)?.pixel_hash ?? null;
    const seek = framesOf(replies[k + 1], 1, `the seek to frame ${n}`)[0];
    assert.equal(seek?.frame, n, `the seek to frame ${n} draws frame ${n}`);
    return { n, play, seek: seek.pixel_hash ?? null };
  });
  console.log(`${BUDGET} hashes by time: ${rows.map((r) => `${r.n / FPS}s play ${r.play} seek ${r.seek}`).join('; ')}`);
  assert.deepEqual(rows.filter((r) => typeof r.play !== 'string' || typeof r.seek !== 'string').map((r) => `t = ${r.n / FPS} s`), [], 'each sampled time has a pixel hash by playing and by seeking');
  assert.equal(new Set(rows.map((r) => r.play)).size, SAMPLES.length, 'the orbit draws a different picture at each of the 10 sampled times, so no blank frame matches a blank frame');
  assert.deepEqual(rows.filter((r) => r.play !== r.seek).map((r) => `t = ${r.n / FPS} s (frame ${r.n}): played ${r.play}, sought ${r.seek}`), [], 'seeking and playing give the same pixel hash at every sampled time');
});
