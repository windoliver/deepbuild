import assert from 'node:assert/strict';
import test from 'node:test';
import { TEST_LIMIT, openWorld } from './helpers.mjs';
import { EXTRA_LINE_DOC, unknownId } from './planted-words.mjs';

const CALLS = 10;
const docs = Array.from({ length: CALLS }, (_, i) => `${EXTRA_LINE_DOC}${String(i + 1).padStart(17, '0')}`);
const isReading = (event) => event.kind === 'reading.recorded';
const names = (event, pid) => JSON.stringify(event).includes(`${unknownId(pid)} `) || JSON.stringify(event).includes(`${unknownId(pid)}"`);

test('#1803.38270f1e with one line under an unknown ID before each answer, each of 10 calls gets its own answer or canvas_core_exited, and each core ended leaves one reading', TEST_LIMIT, async (t) => {
  const world = await openWorld(t);
  const answers = [];
  for (const doc of docs) answers.push(await world.revisions(doc));

  answers.forEach((answer, i) => {
    const own = answer.reply?.made_for === answer.name;
    const exited = JSON.stringify(answer.refusal ?? null).includes('canvas_core_exited');
    assert.ok(own || exited, `call ${i + 1} must get its own answer or canvas_core_exited; it received ${answer.received}`);
  });
  const cores = world.started('canvas').map((start) => start.pid);
  assert.ok(cores.length > 0, 'no canvas core started, so no line under an unknown ID was written');
  const readings = await world.events((event) => isReading(event) && cores.some((pid) => names(event, pid)), cores.length);
  for (const pid of cores) {
    const held = readings.filter((event) => names(event, pid)).length;
    assert.equal(held, 1, `the record must hold one reading for core ${pid}, ended by its line under the ID ${unknownId(pid)}; it holds ${held}`);
  }
});
