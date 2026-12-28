import assert from 'node:assert/strict';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { REPO, firstParty, live, logicBin, onHost } from './logic.mjs';
import {
  CAPACITY, ID, INTERFACE, ITEM, LIMIT_MS, LINES, LIVE, RATE, TICK, WARM, WINDOW, WARMUP, driver, expectedAt, piece, tickAfter, writesOf,
} from './model.mjs';

const CORES = os.cpus().length;
const PLANTED = CORES + 1;
os.loadavg = () => [PLANTED, PLANTED, PLANTED];
syncBuiltinESMExports();
const bench = await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href);

const SPAN_S = 1200;
const SHAPE_STEPS = 10;
const WARM_FRAMES = 300;
const RUN_FRAMES = 300;
const RUN_MS = 600;
const at = (arrays, name) => {
  const v = arrays[`${ITEM}.${name}`];
  assert.ok(Array.isArray(v), `the step's arrays hold ${ITEM}.${name}: ${Object.keys(arrays).join(', ')}`);
  return v;
};
const fitReference = (machine) => bench.references.some((r) => ['model', 'chip', 'memoryBytes'].every((k) => machine?.[k] === r[k]))
  && machine?.power === 'ac' && machine?.lowPowerMode === false && machine?.thermalState === 'nominal' && Boolean(machine?.macosBuild);

test(`#980.238de3e1 a model of 2,000 live entities, 40 queues, 30 resources and 10 conveyors steps in under 0.3 ms a step on the reference Mac`, { timeout: 5_400_000 }, async (t) => { // deadline: a cold deep-logic build, a 3,730-step bake and five timed runs of live frames; 90 minutes bounds them
  const party = firstParty(INTERFACE);
  const program = driver(party.exports);
  const { writes } = writesOf(program.stations, program.resources, program.calls.length);
  const p = piece(program, party.lib, writes);
  const tally = (op) => program.calls.filter((c) => c.op === op).length;
  assert.deepEqual(
    { queues: tally('queue'), resources: tally('resource'), conveyors: tally('conveyor'), requests: tally('request'), sources: tally('source'), sinks: tally('sink') },
    { queues: 40, resources: 30, conveyors: 10, requests: 30, sources: 10, sinks: 10 },
    'the model is built of 40 queues, 30 resources (one request station each), 10 conveyors, 10 sources and 10 sinks',
  );

  const steps = Array.from({ length: SHAPE_STEPS }, (_, i) => WARM + i);
  const [played] = onHost([{ call: 'playback', piece: p, track: [], steps: WARM + SHAPE_STEPS, at: steps }]);
  assert.equal(played.ok, true, `playback of the model's first ${WARM + SHAPE_STEPS} steps: ${JSON.stringify(played).slice(0, 2000)}`);
  for (const [i, k] of steps.entries()) {
    const got = played.arrays[i];
    assert.equal(got?.step, k, `playback answers step ${k}`);
    const arrays = got.arrays;
    assert.deepEqual(at(arrays, 'built'), program.calls.map((c) => c.want), `step ${k}: every builder call was taken, each station and resource at the index it was built in`);
    const clock = at(arrays, 'clock');
    const tick = Math.round(clock[0] / TICK) - 1;
    assert.equal(tick, tickAfter(k), `step ${k}: the model's clock reads ${clock[0]} s, ${tickAfter(k)} ticks of 1/${RATE} s run`);
    assert.deepEqual([clock[1], clock[2]], [WINDOW, WARMUP], `step ${k}: the statistics window is ${WINDOW} s past a warm-up of ${WARMUP} s`);
    assert.ok(clock[0] > WINDOW + WARMUP, `step ${k}: the statistics read a full sliding window (${clock[0]} s run)`);
    const count = at(arrays, 'count');
    assert.equal(count.length, program.stations + 1, `step ${k}: a count for each of ${program.stations} stations and the whole model`);
    assert.equal(count[program.stations], LIVE, `step ${k}: ${LIVE} entities are live`);
    const kinds = at(arrays, 'kind');
    assert.equal(kinds.filter((x) => x >= 0).length, LIVE, `step ${k}: ${LIVE} entity rows are in use`);
    assert.equal(at(arrays, 'made_n')[0] - at(arrays, 'out_n')[0], LIVE, `step ${k}: made less taken out is ${LIVE}`);
    const want = expectedAt(tick, program.calls, program.stations);
    assert.deepEqual(count.slice(0, program.stations), want, `step ${k}: each station holds what its line's schedule gives at tick ${tick}`);
    const where = new Array(program.stations).fill(0);
    at(arrays, 'at').forEach((s, r) => { if (kinds[r] >= 0 && s >= 0) where[s] += 1; });
    assert.deepEqual(where, want, `step ${k}: the live rows sit where the counts say`);
    const conveyors = program.calls.filter((c) => c.op === 'conveyor').map((c) => count[c.want]);
    assert.ok(conveyors.every((n) => n > 0), `step ${k}: each of the ${LINES} conveyors carries cases: ${conveyors.join(', ')}`);
    const requests = program.calls.filter((c) => c.op === 'request');
    const busy = program.calls.filter((c) => c.op === 'resource').map((r) => count[requests.find((q) => q.args.r === r.want).want]);
    assert.deepEqual(at(arrays, 'busy'), busy, `step ${k}: each resource is busy with the entities its request station holds`);
    assert.deepEqual(at(arrays, 'cap'), new Array(program.resources).fill(CAPACITY), `step ${k}: each of the ${program.resources} resources has capacity ${CAPACITY}`);
  }

  const session = live(logicBin());
  try {
    const opened = await session.call({ call: 'view', piece: p, track: [], span: SPAN_S });
    assert.equal(opened.ok, true, `view opens the model: ${JSON.stringify(opened).slice(0, 2000)}`);
    const id = opened.session;
    let k = WARM + SHAPE_STEPS;
    const seek = (step) => ({ call: 'frame', session: id, seek: (step + 0.5) / RATE });
    for (let i = 0; ; i++) {
      const f = await session.call(seek(k));
      assert.notEqual(f.ok, false, `frame toward step ${k}: ${JSON.stringify(f).slice(0, 1500)}`);
      assert.deepEqual(f.traps ?? [], [], `the model traps nothing on its way to step ${k}`);
      if (f.at === k + 1 && f.stale === false) break;
      assert.ok(i < 100_000, `the view reaches step ${k}`);
    }
    const frame = async () => {
      k += 1;
      assert.ok(k < SPAN_S * RATE, `step ${k} is inside the view's ${SPAN_S} s span`);
      const f = await session.call(seek(k));
      assert.notEqual(f.ok, false, `frame at step ${k}: ${JSON.stringify(f).slice(0, 1500)}`);
      assert.deepEqual(f.traps ?? [], [], `step ${k} traps nothing`);
      return f.steps === 1 && f.at === k + 1 ? f.eval_ns : null;
    };
    for (let i = 0; i < WARM_FRAMES; i++) await frame();
    const runs = [];
    const idle = [];
    const loads = [];
    const counts = [];
    for (let r = 0; r < 5; r++) {
      const mark = bench.idleMark();
      const start = os.loadavg()[0];
      const t0 = performance.now();
      let ns = 0;
      let n = 0;
      while (n < RUN_FRAMES || performance.now() - t0 < RUN_MS) { const e = await frame(); if (e !== null) { ns += e; n += 1; } } // deadline: each run lasts at least 600 ms of one-step frames, so its idle cores are read over more than 100 ms
      idle.push(bench.idleSince(mark));
      loads.push({ start, end: os.loadavg()[0] });
      counts.push(n);
      runs.push(ns / n / 1e6);
    }
    const machine = bench.fingerprint();
    const verdict = bench.judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
    const shown = `${LIVE} live entities, 40 queues, 30 resources, 10 conveyors: mean step ${runs.map((x) => x.toFixed(4)).join(', ')} ms over ${counts.join(', ')} one-step frames against ${LIMIT_MS} ms; idle cores ${idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ')}; one-minute load read ${loads.map((l) => `${l.start}/${l.end}`).join(', ')} on ${CORES} cores (planted above them); ${machine.model ?? 'no model'}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
    console.log(`${ID} ${shown}`);
    assert.notEqual(verdict.status, 'FAIL', `FAIL ${shown}`);
    assert.notEqual(verdict.status, 'BLOCKED', `BLOCKED ${shown}`);
    if (verdict.status === 'PASS') return;
    const fit = fitReference(machine) && idle.every((c) => Number.isFinite(c) && c >= 1000);
    if (fit) assert.notEqual(verdict.status, 'INCONCLUSIVE', `on a fit reference Mac with every run leaving a core or more idle, the judge read INCONCLUSIVE: ${shown}`);
    t.skip(`INCONCLUSIVE: ${shown}`);
  } finally {
    session.stop();
  }
});
