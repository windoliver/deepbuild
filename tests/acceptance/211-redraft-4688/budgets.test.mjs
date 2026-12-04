import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import {
  ID, MOVES, bakeLine, bakeOnce, bench, buildDeepLogic, cleanUp, median, once, piece, replies, settle, writeInput,
} from './helpers.mjs';

const MOVE_FUEL = 65_536;
const MOVES_MS = 0.3;
const CHECKPOINT_MS = 0.1;
const CHECKPOINT_BYTES = 2048;
const MOVE_STEPS = 750;
const STEADY_FROM = 10;
const CHECKPOINT_STEPS = 250;
const CHECKPOINT_BAKES = 4;
const MAP_CHANGES = 50;
const MAP_PARTS = ['map', 'map_changed', 'map_bytes', 'map_ns'];

before(() => {
  buildDeepLogic();
},
// deadline: the release build of deep-logic waits for the machine's build slot
{ timeout: 13 * 60_000 });
after(cleanUp);

const rowOf = (reply, k, id) => reply.steps[k]?.items?.[id];

test(`${ID} 8 moves a step add under ${MOVES_MS} ms of CPU in the app, and an item without pages does no page work per step or at its checkpoints`,
  // deadline: three checking bakes, then a warm-up pair and five timed pairs of release bakes
  { timeout: 4 * 60_000 },
  (t) => {
    const moving = piece('world', { paged: true, asks: true, every: 1_000_000 });
    const still = piece('world', { paged: true, asks: false, every: 1_000_000 });
    const plain = piece('plain', { paged: false, asks: false, every: 10 });

    const a = bakeOnce(bakeLine(moving, MOVE_STEPS));
    assert.equal(a?.ok, true, `the world asking ${MOVES} pages a step must bake: ${JSON.stringify(a).slice(0, 1500)}`);
    const b = bakeOnce(bakeLine(still, MOVE_STEPS));
    assert.equal(b?.ok, true, `the same world asking for nothing must bake: ${JSON.stringify(b).slice(0, 1500)}`);
    for (let k = STEADY_FROM; k < MOVE_STEPS; k++) {
      const [ra, rb] = [rowOf(a, k, 'world'), rowOf(b, k, 'world')];
      assert.ok(ra && rb, `step ${k} must have a row in both bakes`);
      assert.equal(ra.fuel - rb.fuel, MOVES * MOVE_FUEL, `step ${k} of the world asking ${MOVES} pages a step must run ${MOVES} moves, ${MOVES * MOVE_FUEL} fuel more than the same step asking for nothing: ${ra.fuel} against ${rb.fuel}`);
      assert.ok(ra.pages_ns > 0, `step ${k} with ${MOVES} moves must read the moves' time: ${JSON.stringify(ra)}`);
      assert.equal(rb.pages_ns ?? 0, 0, `step ${k} with no moves must read no moves' time: ${JSON.stringify(rb)}`);
    }

    const c = bakeOnce(bakeLine(plain, MOVE_STEPS));
    assert.equal(c?.ok, true, `the item without pages must bake: ${JSON.stringify(c).slice(0, 1500)}`);
    const busySteps = [];
    for (let k = 0; k < MOVE_STEPS; k++) {
      const row = rowOf(c, k, 'plain');
      assert.ok(row, `step ${k} of the item without pages must have a row`);
      if ((row.pages_ns ?? 0) !== 0) busySteps.push(k);
    }
    assert.deepEqual(busySteps, [], 'an item without pages does no page work on any step');
    const marks = c.checkpoints?.plain ?? [];
    assert.ok(marks.length >= MOVE_STEPS / 10 - 1, `the item without pages must checkpoint every 10 steps: ${marks.length} checkpoints`);
    const paged = marks.filter((mark) => MAP_PARTS.some((part) => part in mark)).map((mark) => mark.step);
    assert.deepEqual(paged, [], 'no checkpoint of an item without pages carries a page map part');

    const inputs = { moving: writeInput([bakeLine(moving, MOVE_STEPS)]), still: writeInput([bakeLine(still, MOVE_STEPS)]) };
    const pair = (round) => {
      const mark = bench.idleMark();
      const order = round % 2 ? ['still', 'moving'] : ['moving', 'still'];
      const ran = {};
      for (const side of order) ran[side] = once(inputs[side]);
      const idle = bench.idleSince(mark);
      for (const side of order) assert.equal(replies(ran[side].stdout)[0]?.ok, true, `the ${side} bake must answer ok`);
      return { cpuMoving: ran.moving.cpuMs, cpuStill: ran.still.cpuMs, load: { start: ran[order[0]].loadStart, end: ran[order[1]].loadEnd }, idle };
    };
    pair(0);
    const five = [1, 2, 3, 4, 5].map(pair);
    const runs = five.map((p) => Math.max(0, p.cpuMoving - p.cpuStill) / MOVE_STEPS);
    const shown = five.map((p, k) => `run ${k + 1}: ${p.cpuMoving} ms CPU with moves, ${p.cpuStill} ms without, over ${MOVE_STEPS} steps: ${runs[k].toFixed(4)} ms a step`).join('; ');
    settle(t, `${MOVES} moves a step add under ${MOVES_MS} ms of CPU`, {
      limit: MOVES_MS, runs, loads: five.map((p) => p.load), idle: five.map((p) => p.idle), machine: bench.fingerprint(), shown,
    });
  });

test(`${ID} a checkpoint with ${MAP_CHANGES} changed page map entries adds under ${CHECKPOINT_MS} ms and 2 KB`,
  // deadline: a warm-up run and five timed runs, each one deep-logic process baking four short worlds
  { timeout: 4 * 60_000 },
  (t) => {
    const world = piece('world', { paged: true, asks: true, every: 10 });
    const input = writeInput(Array.from({ length: CHECKPOINT_BAKES }, () => bakeLine(world, CHECKPOINT_STEPS)));
    const read = (run) => {
      const answers = replies(run.stdout);
      assert.equal(answers.length, CHECKPOINT_BAKES, `one deep-logic process must answer each of its ${CHECKPOINT_BAKES} bakes: ${run.output.slice(-1500)}`);
      const marks = answers.flatMap((answer) => {
        assert.equal(answer.ok, true, `the world must bake: ${JSON.stringify(answer).slice(0, 1500)}`);
        return (answer.checkpoints?.world ?? []).filter((mark) => mark.step >= 30);
      });
      assert.ok(marks.length >= CHECKPOINT_BAKES * 20, `each bake must checkpoint every 10 steps from step 30: ${marks.length} checkpoints`);
      for (const mark of marks) {
        assert.equal(mark.map_changed, MAP_CHANGES, `the checkpoint at step ${mark.step} must hold ${MAP_CHANGES} changed page map entries: ${JSON.stringify({ ...mark, map: undefined })}`);
        assert.ok(Number.isFinite(mark.map_ns) && mark.map_ns >= 0, `the checkpoint at step ${mark.step} must read its map's time: ${mark.map_ns}`);
        assert.ok(mark.map_bytes <= CHECKPOINT_BYTES, `a checkpoint with ${MAP_CHANGES} changed map entries adds under 2 KB: the one at step ${mark.step} adds ${mark.map_bytes} bytes`);
      }
      return { ms: median(marks.map((mark) => mark.map_ns)) / 1e6, bytes: Math.max(...marks.map((mark) => mark.map_bytes)) };
    };
    read(once(input));
    const five = [1, 2, 3, 4, 5].map(() => {
      const run = once(input);
      return { ...read(run), load: { start: run.loadStart, end: run.loadEnd }, idle: run.idle, elapsedMs: run.elapsedMs };
    });
    const runs = five.map((r) => r.ms);
    const shown = five.map((r, k) => `run ${k + 1}: median ${r.ms.toFixed(4)} ms, at most ${r.bytes} bytes, ${r.elapsedMs.toFixed(0)} ms long`).join('; ');
    settle(t, `a checkpoint with ${MAP_CHANGES} changed map entries adds under ${CHECKPOINT_MS} ms`, {
      limit: CHECKPOINT_MS, runs, loads: five.map((r) => r.load), idle: five.map((r) => r.idle), machine: bench.fingerprint(), shown,
    });
  });
