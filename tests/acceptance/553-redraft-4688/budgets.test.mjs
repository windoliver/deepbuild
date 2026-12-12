import assert from 'node:assert/strict';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import test from 'node:test';
import {
  ARMY_STEPS, BENCHMARK, DOC, HEADER, UNITS, armyDoc, armyPlays, armyProgram, bareDoc, evidenceStore, isDraw, messagesOf, presentedProblem,
  rallyDoc, rallyPlays, rallyProgram, runShow, scenario, showCall,
} from './pieces.mjs';

const CORES = os.cpus().length;
const PLANTED_LOAD = CORES * 2 + 1;
os.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();
const { fingerprint, idleMark, idleSince, judgeLimit, references } = await import(BENCHMARK);

const STEPS = 600;
const WINDOW = 8;
const LIMITS = { windowMs: 4, checkpointMs: 0.5, frameBytes: 128, drawBytes: 64, lockstepMs: 4 };
const machine = fingerprint();
const fit = references.some((r) => ['model', 'chip', 'memoryBytes'].every((k) => machine[k] === r[k]))
  && machine.power === 'ac' && machine.lowPowerMode === false && machine.thermalState === 'nominal' && Boolean(machine.macosBuild);

function timedRuns(input, read) {
  runShow(input);
  const runs = [];
  for (let k = 0; k < 5; k++) {
    const start = os.loadavg()[0];
    const mark = idleMark();
    const replies = runShow(input);
    const idle = idleSince(mark);
    const end = os.loadavg()[0];
    runs.push({ idle, load: { start, end }, ...read(replies, k) });
  }
  return runs;
}

function inconclusive(verdict, runs) {
  if (verdict.status !== 'INCONCLUSIVE') return null;
  const idle = runs.map((r) => r.idle);
  if (fit && idle.every((x) => Number.isFinite(x) && x >= 1000)) return null;
  return `INCONCLUSIVE: ${verdict.reason}; idle ${JSON.stringify(idle)} thousandths of a core over the five runs`;
}

const loadsPlanted = (runs) => runs.every((r) => r.load.start > CORES && r.load.end > CORES);

function budgetOf(replies, at, what) {
  const check = replies[at]?.check;
  assert.equal(check?.kind, 'net.budget', `${what}: the match reply holds no net.budget report: ${JSON.stringify(replies[at]).slice(0, 2000)}`);
  assert.ok(Array.isArray(check.runs) && check.runs.length === 5, `${what}: net.budget reports ${check.runs?.length} runs, not five: ${JSON.stringify(check).slice(0, 2000)}`);
  return check;
}

let rally = null;
function rallyBudget() {
  if (rally) return rally;
  const store = evidenceStore([rallyProgram()]);
  try {
    const document = rallyDoc(DOC.rally, { window: WINDOW });
    const input = scenario(store.dir, [DOC.rally], [showCall(DOC.rally, document), { call: 'match', doc: DOC.rally, steps: STEPS, plays: rallyPlays(STEPS), check: 'net.budget', on: ['app'] }]);
    const shown = presentedProblem(runShow(input)[0], 'the two-player piece with window 8');
    assert.equal(shown, null, shown ?? '');
    rally = timedRuns(input, (replies, k) => {
      const check = budgetOf(replies, 1, `the two-player piece, run ${k + 1}`);
      assert.equal(check.window, WINDOW, `run ${k + 1}: net.budget measured window ${check.window}, not the full window of ${WINDOW}`);
      return {
        windowMs: Math.max(...check.runs.map((r) => r.window_ms)),
        checkpointMs: Math.max(...check.runs.map((r) => r.checkpoint_ms)),
        report: check.runs,
      };
    });
    return rally;
  } finally {
    store.drop();
  }
}

function frameBytes() {
  const store = evidenceStore([rallyProgram()]);
  try {
    const document = rallyDoc(DOC.rally, { window: WINDOW });
    const replies = runShow(scenario(store.dir, [DOC.rally], [showCall(DOC.rally, document), { call: 'match', doc: DOC.rally, steps: STEPS, plays: rallyPlays(STEPS), relay: { seed: 553, log: true } }]));
    const shown = presentedProblem(replies[0], 'the two-player piece with window 8');
    assert.equal(shown, null, shown ?? '');
    return messagesOf(replies[1]?.relay, 'the two-player match');
  } finally {
    store.drop();
  }
}

function drawBytes() {
  const store = evidenceStore([rallyProgram()]);
  try {
    const drawn = rallyDoc(DOC.drawn, { draw_after: ['serve'] });
    const undrawn = rallyDoc(DOC.undrawn, { draw_after: [] });
    const match = (doc) => ({ call: 'match', doc, steps: STEPS, plays: rallyPlays(STEPS), relay: { seed: 553, log: true } });
    const replies = runShow(scenario(store.dir, [DOC.drawn, DOC.undrawn], [showCall(DOC.drawn, drawn), showCall(DOC.undrawn, undrawn), match(DOC.drawn), match(DOC.undrawn)]));
    for (const [i, what] of ['the piece that draws after serve', 'the same piece with no draws'].entries()) {
      const shown = presentedProblem(replies[i], what);
      assert.equal(shown, null, shown ?? '');
    }
    return { drawn: messagesOf(replies[2]?.relay, 'the match with draws'), undrawn: messagesOf(replies[3]?.relay, 'the match without draws') };
  } finally {
    store.drop();
  }
}

function lockstepBudget() {
  const program = armyProgram();
  const store = evidenceStore([program]);
  try {
    const document = armyDoc(DOC.army, program);
    const input = scenario(store.dir, [DOC.army], [showCall(DOC.army, document), { call: 'match', doc: DOC.army, steps: ARMY_STEPS, plays: armyPlays(ARMY_STEPS), check: 'net.budget', on: ['app'] }]);
    const shown = presentedProblem(runShow(input)[0], 'the 300-unit piece');
    assert.equal(shown, null, shown ?? '');
    return timedRuns(input, (replies, k) => {
      const check = budgetOf(replies, 1, `the 300-unit piece, run ${k + 1}`);
      assert.ok(check.busiest && Number.isFinite(check.busiest.ms), `run ${k + 1}: net.budget reports no busiest match step: ${JSON.stringify(check).slice(0, 1500)}`);
      return { busiestMs: check.busiest.ms, window: check.window, snapshot: check.rollback_snapshot_bytes, checkpoints: check.runs.map((r) => r.checkpoint_ms), ringBytes: check.snapshot_bytes_per_s };
    });
  } finally {
    store.drop();
  }
}

function netWork() {
  const store = evidenceStore([rallyProgram()]);
  try {
    const replies = runShow(scenario(store.dir, [DOC.bare, DOC.rally], [
      showCall(DOC.bare, bareDoc(DOC.bare)), { call: 'frames', doc: DOC.bare, count: 120 },
      showCall(DOC.rally, rallyDoc(DOC.rally, {})), { call: 'frames', doc: DOC.rally, count: 120 },
    ]));
    for (const [i, what] of [[0, 'the piece without the net module'], [2, 'the two-player piece']]) {
      const shown = presentedProblem(replies[i], what);
      assert.equal(shown, null, shown ?? '');
    }
    return { bare: replies[1]?.frames, netted: replies[3]?.frames };
  } finally {
    store.drop();
  }
}

test('#553.b6df6698 with a full window of 8 match steps the two-player piece restores and steps again in under 4 ms of CPU, and a frame with one step outstanding and two entries is under 128 B', { timeout: 3_600_000 }, (t) => { // deadline: the match runs and net.budget's five runs each take seconds; a hung build or child fails here
  const found = frameBytes();
  assert.deepEqual(found.problems, [], found.problems.join('\n'));
  const pairs = found.messages.filter((m) => m.entries.length === 2);
  assert.ok(pairs.length > 0, `no message in the ${found.rows} frames carries two entries, so no such frame was read`);
  const alone = pairs.map((m) => ({ step: m.step, player: m.player, bytes: HEADER + 2 + m.bytes }));
  const over = alone.filter((m) => m.bytes >= LIMITS.frameBytes);
  assert.deepEqual(over, [], `a frame of one outstanding step with two entries takes ${Math.max(...over.map((m) => m.bytes))} B, not under ${LIMITS.frameBytes}`);
  const carried = pairs.filter((m) => m.count === 1).map((m) => ({ step: m.step, player: m.player, bytes: m.frameBytes }));
  assert.deepEqual(carried.filter((m) => m.bytes >= LIMITS.frameBytes), [], `a frame the relay carried with one step and two entries is ${LIMITS.frameBytes} B or more`);

  const runs = rallyBudget();
  assert.ok(loadsPlanted(runs), `the planted one-minute load didn't hold above the ${CORES} cores: ${JSON.stringify(runs.map((r) => r.load))}`);
  const verdict = judgeLimit({ limit: LIMITS.windowMs, runs: runs.map((r) => r.windowMs), fingerprint: machine, loads: runs.map((r) => r.load), idle: runs.map((r) => r.idle) });
  const why = inconclusive(verdict, runs);
  if (why) return t.skip(why);
  assert.equal(verdict.status, 'PASS', `restoring the window of ${WINDOW} and stepping it again: ${JSON.stringify(verdict)}; net.budget's runs ${JSON.stringify(runs.map((r) => r.report))}`);
});

test("#553.b6df6698 the two-player piece takes one match step's checkpoints in under 0.5 ms, and a draw's commitment and reveal add under 64 B to their messages", { timeout: 3_600_000 }, (t) => { // deadline: the match runs and net.budget's five runs each take seconds; a hung build or child fails here
  const { drawn, undrawn } = drawBytes();
  assert.deepEqual([...drawn.problems, ...undrawn.problems], [], [...drawn.problems, ...undrawn.problems].join('\n'));
  const plain = new Map(undrawn.messages.map((m) => [`${m.player}:${m.step}`, m]));
  const added = [];
  const unpaired = [];
  for (const m of drawn.messages.filter((x) => x.entries.some(isDraw))) {
    const other = plain.get(`${m.player}:${m.step}`);
    const rest = m.entries.filter((e) => !isDraw(e));
    if (!other || other.hashed !== m.hashed || JSON.stringify(other.entries) !== JSON.stringify(rest)) { unpaired.push({ player: m.player, step: m.step, entries: m.entries, other: other?.entries ?? null }); continue; }
    const kinds = m.entries.filter(isDraw).map((e) => e[0]);
    added.push({ player: m.player, step: m.step, kinds, bytes: m.bytes - other.bytes });
  }
  assert.deepEqual(unpaired, [], 'a message with a draw entry has no message of the same player and step that holds the same other entries in the match without draws');
  assert.ok(added.some((a) => a.kinds.includes('draw.commit')), `no message carried a draw's commitment: ${JSON.stringify(added).slice(0, 1500)}`);
  assert.ok(added.some((a) => a.kinds.includes('draw.reveal')), `no message carried a draw's reveal: ${JSON.stringify(added).slice(0, 1500)}`);
  const heavy = added.filter((a) => a.bytes >= LIMITS.drawBytes * a.kinds.length);
  assert.deepEqual(heavy, [], `a draw's commitment or reveal adds ${LIMITS.drawBytes} B or more to its message`);

  const runs = rallyBudget();
  assert.ok(loadsPlanted(runs), `the planted one-minute load didn't hold above the ${CORES} cores: ${JSON.stringify(runs.map((r) => r.load))}`);
  const verdict = judgeLimit({ limit: LIMITS.checkpointMs, runs: runs.map((r) => r.checkpointMs), fingerprint: machine, loads: runs.map((r) => r.load), idle: runs.map((r) => r.idle) });
  const why = inconclusive(verdict, runs);
  if (why) return t.skip(why);
  assert.equal(verdict.status, 'PASS', `one match step's checkpoints: ${JSON.stringify(verdict)}; net.budget's runs ${JSON.stringify(runs.map((r) => r.report))}`);
});

test("#553.b6df6698 in lockstep the 300-unit piece's busiest 20 Hz match step runs in under 4 ms of CPU with no rollback checkpoint, and a piece without the net module gains no work per frame", { timeout: 3_600_000 }, (t) => { // deadline: the match runs and net.budget's five runs each take seconds; a hung build or child fails here
  const { bare, netted } = netWork();
  assert.ok(Array.isArray(bare) && bare.length === 120, `the piece without the net module drew ${bare?.length} frames, not 120`);
  assert.ok(Array.isArray(netted) && netted.length === 120 && netted.every((f) => Number.isFinite(f.net_ns)), 'the two-player piece\'s frames report no net module work (net_ns)');
  const worked = bare.filter((f) => f.net_ns !== 0).map((f) => ({ t: f.t, net_ns: f.net_ns }));
  assert.deepEqual(worked, [], 'the net module works in frames of a piece without it');

  const runs = lockstepBudget();
  assert.deepEqual(runs.map((r) => r.window), [0, 0, 0, 0, 0], 'net.budget measured the lockstep piece with a window');
  assert.deepEqual(runs.map((r) => r.snapshot), [0, 0, 0, 0, 0], 'net.budget counts rollback snapshot bytes in lockstep');
  assert.deepEqual(runs.flatMap((r) => r.checkpoints).filter((ms) => ms !== 0), [], 'a lockstep match step takes rollback checkpoints');
  assert.deepEqual(runs.map((r) => Object.keys(r.ringBytes ?? {}).length), [0, 0, 0, 0, 0], 'a rollback ring writes snapshot bytes in lockstep');
  assert.ok(loadsPlanted(runs), `the planted one-minute load didn't hold above the ${CORES} cores: ${JSON.stringify(runs.map((r) => r.load))}`);
  const verdict = judgeLimit({ limit: LIMITS.lockstepMs, runs: runs.map((r) => r.busiestMs), fingerprint: machine, loads: runs.map((r) => r.load), idle: runs.map((r) => r.idle) });
  const why = inconclusive(verdict, runs);
  if (why) return t.skip(why);
  assert.equal(verdict.status, 'PASS', `the ${UNITS}-unit piece's busiest match step in lockstep: ${JSON.stringify(verdict)}`);
});
