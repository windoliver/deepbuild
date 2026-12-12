import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { answered, fiveRuns, judge, lasted, median, once, shown } from './helpers.mjs';
import { BOIDS, MIB, PAGE, STATE_PAGES, bigProgram, flockProgram, stateProgram } from './programs.mjs';

const piece = (id, p, params) => ({ seed: 534, items: { [id]: { kind: 'logic@1', params: { program: p.sha, ...params } } }, assets: { [p.sha]: p.b64 } });
const FLOCK = { writes: { pos: { type: 'vec2', count: BOIDS } }, budget: { fuel: 10_000_000 } };
const STATE = { writes: { save: { type: 'i32' } }, budget: { memory: 4 } };
const STATE_BYTES = STATE_PAGES * PAGE;
const sum = (xs) => xs.reduce((a, b) => a + b, 0);

async function writeEntry(d, id, program, params, name) {
  const { reply } = await answered(d, { call: 'check', piece: piece(id, program, params) });
  const entry = reply.items?.[id]?.layout?.entries?.find((e) => e.region === 'writes' && e.name === name);
  assert.ok(entry && Number.isInteger(entry.offset), `check lays out ${id}.${name} in its write region: ${shown(reply)}`);
  return entry;
}

test('#534.e281f3dd rewriting a 1 MB program takes under 200 ms once at check, in five runs', { timeout: 1_100_000 }, async (t) => { // deadline: the release build, then six runs of a few seconds each
  let seed = 0;
  const runs = await fiveRuns(async (d) => {
    const { reply: about } = await d.call({ call: 'about' });
    assert.equal(about?.interface, 'logic@1', `deep-logic answered about with ${shown(about)}`);
    const checks = [];
    const started = performance.now();
    while (!lasted(started, checks.length, 4) && checks.length < 40) {
      const program = bigProgram(++seed);
      assert.ok(program.bytes.length >= MIB, `the program is at least 1 MB, not ${program.bytes.length} bytes`);
      const { reply, ms } = await answered(d, { call: 'check', piece: piece('big', program, { writes: { k: { type: 'i32' } } }) });
      assert.equal(reply.items?.big?.program, program.sha, `check answered for the 1 MB program ${program.sha}: ${shown(reply)}`);
      checks.push(ms);
    }
    return sum(checks) / checks.length;
  });
  judge(t, 'ms to check a 1 MB program, its rewrite included (mean of each run\'s checks)', 200, runs);
});

test('#534.e281f3dd a flock step takes under 0.5 ms of CPU with the metering, in five runs', { timeout: 1_100_000 }, async (t) => { // deadline: the release build, then six runs of a few seconds each
  const flock = await once(async (d) => {
    const entry = await writeEntry(d, 'flock', flockProgram(0), FLOCK, 'pos');
    assert.equal(entry.size, BOIDS * 16, `flock.pos holds ${BOIDS} vec2 of two f64: ${shown(entry)}`);
    const built = flockProgram(entry.offset);
    const { reply } = await answered(d, { call: 'bake', piece: piece('flock', built, FLOCK), steps: 4, track: [] });
    const steps = reply.steps ?? [];
    assert.ok(steps.length >= 3, `the flock's bake records its steps: ${shown(reply.steps)}`);
    for (const step of steps) assert.ok(step.items?.flock?.fuel > 0, `step ${step.step} is metered, with the fuel it used: ${shown(step.items)}`);
    const positions = steps.map((step) => shown(step.arrays?.['flock.pos'])).filter((p) => p !== undefined);
    assert.notEqual(positions[0], positions.at(-1), `the flock moves from step to step: ${positions[0]} then ${positions.at(-1)}`);
    return built;
  });
  const runs = await fiveRuns(async (d) => {
    const { reply: view } = await answered(d, { call: 'view', piece: piece('flock', flock, FLOCK), track: [], span: 3600 });
    let frames = 0;
    let steps = 0;
    let cpu = 0;
    const started = performance.now();
    while (!lasted(started, frames, 600) && frames < 20_000) {
      const { reply } = await answered(d, { call: 'frame', session: view.session, play: true });
      assert.ok(Number.isInteger(reply.steps) && Number.isFinite(reply.eval_ns), `a frame reports the steps it ran and their CPU time: ${shown(reply)}`);
      frames += 1;
      steps += reply.steps;
      cpu += reply.eval_ns;
    }
    assert.ok(steps >= frames / 2, `the live flock stepped: ${steps} steps in ${frames} frames of 1/60 s`);
    return cpu / steps / 1e6;
  });
  judge(t, 'ms of CPU per flock step of 100 boids, metered (each run\'s total over its steps)', 0.5, runs);
});

test('#534.e281f3dd a checkpoint of a 4 MiB memory takes under 2 ms, in five runs', { timeout: 1_100_000 }, async (t) => { // deadline: the release build, then six runs of a few seconds each
  const params = { ...STATE, checkpoint: { every: 60, budget: 256 * MIB } };
  const state = await once(async (d) => stateProgram((await writeEntry(d, 'state', stateProgram(0), params, 'save')).offset));
  const runs = await fiveRuns(async (d) => {
    const ns = [];
    let bakes = 0;
    const started = performance.now();
    while (!lasted(started, bakes, 1) && bakes < 20) {
      const { reply } = await answered(d, { call: 'bake', piece: piece('state', state, params), steps: 1800, track: [] });
      const kept = reply.ring?.state?.checkpoints ?? [];
      assert.ok(kept.length >= 20, `the ring keeps a checkpoint every 60 of 1,800 steps: ${shown(reply.ring)}`);
      for (const c of kept) {
        assert.equal(c.memory, STATE_BYTES, `checkpoint at step ${c.step} holds the whole 4 MiB memory, every page written since the one before: ${shown(c)}`);
        assert.ok(Number.isFinite(c.ns) && c.ns > 0, `checkpoint at step ${c.step} reports its time: ${shown(c)}`);
        ns.push(c.ns);
      }
      bakes += 1;
    }
    return median(ns) / 1e6;
  });
  judge(t, 'ms to checkpoint a 4 MiB memory (median of each run\'s checkpoints)', 2, runs);
});

test('#534.e281f3dd a save of a 4 MiB memory reads back whole in under 50 ms off the UI thread, in five runs', { timeout: 1_100_000 }, async (t) => { // deadline: the release build, then six runs of a few seconds each
  const params = { ...STATE, saves: { slots: 1, request: 'save' } };
  const state = await once(async (d) => stateProgram((await writeEntry(d, 'state', stateProgram(0), params, 'save')).offset));
  const runs = await fiveRuns(async (d) => {
    const ns = [];
    let bakes = 0;
    const started = performance.now();
    while (!lasted(started, bakes, 1) && bakes < 20) {
      const dir = mkdtempSync(join(tmpdir(), 'deep-534-saves-'));
      try {
        const { reply } = await answered(d, { call: 'bake', piece: piece('state', state, params), steps: 600, track: [], saves_dir: dir });
        const saves = reply.saves ?? [];
        assert.equal(saves.length, 10, `the program asks for slot 1 at every 60th step from 30, ten saves in 600 steps: ${shown(saves)}`);
        for (const s of saves) {
          assert.equal(s.on_ui_thread, false, `the save at step ${s.step} is written off the UI thread: ${shown(s)}`);
          assert.ok(Number.isFinite(s.write_ns) && s.write_ns > 0, `the save at step ${s.step} reports its time to read back whole: ${shown(s)}`);
          ns.push(s.write_ns);
        }
        const newest = saves.at(-1).file;
        assert.ok(typeof newest === 'string' && existsSync(newest), `the slot keeps its newest save: ${shown(saves.at(-1))}`);
        assert.ok(statSync(newest).size >= STATE_BYTES, `the newest save holds all 64 pages of the 4 MiB memory: ${statSync(newest).size} bytes`);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
      bakes += 1;
    }
    return median(ns) / 1e6;
  });
  judge(t, 'ms from a step\'s end until its save of a 4 MiB memory reads back whole (median of each run\'s saves)', 50, runs);
});

test('#534.e281f3dd a piece without logic gains no work per frame, in five runs', { timeout: 1_100_000 }, async (t) => { // deadline: the release build, then six runs of a few seconds each
  const runs = await fiveRuns(async (d) => {
    const { reply: view } = await answered(d, { call: 'view', piece: { seed: 534, items: {} }, track: [], span: 3600 });
    const problems = [];
    let frames = 0;
    let work = 0;
    const started = performance.now();
    while (!lasted(started, frames, 2000) && frames < 100_000) {
      const { reply } = await answered(d, { call: 'frame', session: view.session, play: true });
      if (reply.steps !== 0 || reply.eval_ns !== 0 || reply.saves_ns !== 0) problems.push(`frame ${frames + 1}: ${shown({ steps: reply.steps, eval_ns: reply.eval_ns, saves_ns: reply.saves_ns })}`);
      frames += 1;
      work += (Number(reply.eval_ns) || 0) + (Number(reply.saves_ns) || 0);
    }
    assert.deepEqual(problems.slice(0, 5), [], `a frame of a piece without logic steps nothing and times nothing, in ${problems.length} of ${frames} frames`);
    return work / frames;
  });
  judge(t, 'ns of logic work per frame of a piece without logic (each run\'s total over its frames)', 0, runs);
});
