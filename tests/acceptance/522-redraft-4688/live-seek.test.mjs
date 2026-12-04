import assert from 'node:assert/strict';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import { after, before, test } from 'node:test';
import { fingerprint, judgeLimit } from '../../../scripts/benchmark.mjs';
import {
  EVAL_LIMIT_MS, ID, S50, SEEK_STEPS, UI_LIMIT_MS, buildPhysics, checkLive, checkPlanted, cleanBuild, everyIdle, fitMac,
  framesOf, maxMs, openPhysics, over, show, shownRuns, straightCall, timedRun,
} from './helpers.mjs';

const CORES = os.cpus().length;
const PLANTED_LOAD = CORES + 8;
os.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();

const PLANTED = 'simulate_runs_all_steps';
let bin = '';
const opened = [];
const open = (planted) => {
  const p = openPhysics(bin, planted);
  opened.push(p);
  return p;
};

before(() => { bin = buildPhysics(); }, { timeout: 1_140_000 }); // deadline: the cold deep-physics build in buildPhysics, inside the lane's cap
after(() => {
  for (const p of opened.splice(0)) p.close();
  cleanBuild();
});

function plantedLoads(runs) {
  for (const r of runs)
    assert.ok(r.load.start > CORES && r.load.end > CORES, `${ID} the one-minute load stand-in reads above the ${CORES} cores at each run's start and end: ${show(r.load)}`);
}

async function straightHashes(physics, stamped) {
  const reply = await physics.call(straightCall(stamped));
  assert.equal(reply?.ok, true, `${ID} deep-physics bakes the lab straight with the stamped grab: ${show(reply)}`);
  const hashes = reply.step_hashes;
  assert.ok(Array.isArray(hashes) && hashes.length === S50 + 1, `${ID} the straight run gives the step hash of each state 0 to ${S50}: got ${Array.isArray(hashes) ? hashes.length : show(hashes)}`);
  return hashes;
}

function inconclusive(t, runs, machine, shown) {
  if (fitMac(machine) && everyIdle(runs))
    assert.fail(`${ID} INCONCLUSIVE on a fit reference Mac with every run leaving a core or more idle: the judge read something other than the idle cores. ${shown}`);
  t.skip(`INCONCLUSIVE ${ID} ${shown}`);
}

test(`${ID} a live view of the ball-and-goal lab over 60 s with no bake: a grab at 2 s then a seek to 50 s run ${SEEK_STEPS} steps across frames, each simulate phase within 4 ms of the render worker's CPU and each UI thread under 2 ms, the last stepped state shown stale until the 50 s frame lands equal to a straight run by step hash, and a second seek to 10 s lands within one checkpoint spacing`, { timeout: 900_000 }, async (t) => { // deadline: the whole test after the build: six runs of three live sessions
  const physics = open();
  const plan = [false, false, true];
  const warm = await timedRun(physics, plan);
  const stamped = warm.sessions[0].grab.stamped;
  assert.ok(stamped, `${ID} the grab frame names its stamped entry: ${show(warm.sessions[0].grab)}`);
  const straight = await straightHashes(physics, stamped);
  const runs = [];
  for (let k = 0; k < 5; k++) runs.push(await timedRun(physics, plan));
  for (const run of [warm, ...runs]) {
    for (const s of run.sessions) {
      assert.deepEqual(s.grab.stamped, stamped, `${ID} every session stamps the same grab`);
      checkLive(s, straight);
    }
  }
  plantedLoads(runs);
  const machine = fingerprint();
  const evalRuns = runs.map((r) => maxMs(r, 'eval_ns'));
  const uiRuns = runs.map((r) => maxMs(r, 'ui_ns'));
  const loads = runs.map((r) => r.load);
  const idle = runs.map((r) => r.idle);
  const evalVerdict = judgeLimit({ limit: EVAL_LIMIT_MS, runs: evalRuns, fingerprint: machine, loads, idle });
  const uiVerdict = judgeLimit({ limit: UI_LIMIT_MS, runs: uiRuns, fingerprint: machine, loads, idle });
  const shown = [
    shownRuns("the slowest frame's simulate phase (eval_ns) per run", EVAL_LIMIT_MS, runs, evalRuns, evalVerdict, machine),
    shownRuns("the slowest frame's UI thread (ui_ns) per run", UI_LIMIT_MS, runs, uiRuns, uiVerdict, machine),
  ].join('\n');
  t.diagnostic(shown);
  for (const v of [evalVerdict, uiVerdict]) if (v.status === 'BLOCKED') throw Error(`BLOCKED ${ID} ${shown}`);
  assert.notEqual(evalVerdict.status, 'FAIL', `${ID} FAIL: a frame's simulate phase passed the render worker's 4 ms of CPU: ${over(runs, 'eval_ns', EVAL_LIMIT_MS).join('; ')}\n${shown}`);
  assert.notEqual(uiVerdict.status, 'FAIL', `${ID} FAIL: a frame's UI thread passed 2 ms: ${over(runs, 'ui_ns', UI_LIMIT_MS).join('; ')}\n${shown}`);
  if (evalVerdict.status === 'INCONCLUSIVE' || uiVerdict.status === 'INCONCLUSIVE') return inconclusive(t, runs, machine, shown);
  assert.equal(evalVerdict.status, 'PASS', shown);
  assert.equal(uiVerdict.status, 'PASS', shown);
});

test(`${ID} a planted simulate phase that runs all ${SEEK_STEPS} steps in one frame passes 4 ms in that frame and fails, naming the frame`, { timeout: 900_000 }, async (t) => { // deadline: the whole test after the build: six runs of three planted sessions
  const physics = open(PLANTED);
  const plan = [false, false, false];
  const warm = await timedRun(physics, plan);
  const runs = [];
  for (let k = 0; k < 5; k++) runs.push(await timedRun(physics, plan));
  const seekFrames = [warm, ...runs].map((run) => run.sessions.map((s) => checkPlanted(s)));
  plantedLoads(runs);
  const machine = fingerprint();
  const readings = seekFrames.slice(1).map((frames) => Math.max(...frames.map((f) => f.eval_ns)) / 1e6);
  const verdict = judgeLimit({ limit: EVAL_LIMIT_MS, runs: readings, fingerprint: machine, loads: runs.map((r) => r.load), idle: runs.map((r) => r.idle) });
  const shown = shownRuns(`the planted ${PLANTED}: the seek-to-50 s frame's simulate phase (eval_ns) per run`, EVAL_LIMIT_MS, runs, readings, verdict, machine);
  t.diagnostic(shown);
  if (verdict.status === 'BLOCKED') throw Error(`BLOCKED ${ID} ${shown}`);
  assert.notEqual(verdict.status, 'PASS', `${ID} the planted simulate phase that runs all ${SEEK_STEPS} steps in one frame must fail the 4 ms bound, and it passed: ${shown}`);
  if (verdict.status === 'INCONCLUSIVE') return inconclusive(t, runs, machine, shown);
  assert.equal(verdict.status, 'FAIL', shown);
  const named = over(runs, 'eval_ns', EVAL_LIMIT_MS);
  runs.forEach((run, r) => {
    const frames = framesOf(run).filter((f) => f.phase === 'seek 50 s');
    for (const f of frames)
      assert.ok(named.some((line) => line.startsWith(`run ${r + 1}, session ${f.session}, frame ${f.frame} `)), `${ID} the failure names frame ${f.frame} of run ${r + 1}, session ${f.session}, the one that ran all ${SEEK_STEPS} steps: ${named.join('; ')}`);
  });
  t.diagnostic(`${ID} the planted simulate phase fails, naming: ${named.join('; ')}`);
});
