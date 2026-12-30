import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { DEADLINE_ENV, DECODE_ENV, TEST_LIMIT, assertAnswered, assertCanvasReproducer, assertRefused, assertStarts, inProcessTable, onlyCrash, openWorld, sha256 } from './helpers.mjs';
import { FLOOD_LINE, PERSON, TOKEN } from './planted-words.mjs';

const STDERR_CAP = 64 * 1024;

test('#1803.566bbd43 a canvas core killed by a show leaves one event with its name, signal 6 and the call hash, and the call and world in evidence by that hash', TEST_LIMIT, async (t) => {
  const world = await openWorld(t);
  await world.show('boom');

  const event = await onlyCrash(world, 'the show of boom');
  assert.equal(event.data.helper, 'canvas_core');
  assert.equal(event.data.signal, 6);
  assert.equal(event.data.exit, null);
  assert.match(event.data.build, /^[0-9a-f]{64}$/);
  assertCanvasReproducer(world, event, 'boom');
});

test('#1803.a999c777 the call that killed the canvas core is refused the second time, naming the first event, and no second helper starts', TEST_LIMIT, async (t) => {
  const world = await openWorld(t);
  await world.show('boom');
  const first = (await world.crashes(1))[0];
  const again = await world.show('boom');

  const events = await world.crashes(1);
  assert.equal(events.length, 1, `the second show of boom must kill no second helper; the record names ${events.map((event) => event.id).join(' and ') || 'no event'}`);
  assertRefused(again, 'helper_crashed', first.id);
  assertStarts(world, 1, 'after the same call was sent twice');
});

test('#1803.60cb0263 an agent whose deep_show killed the canvas core reads helper_crashed with the handle of the reproducer', TEST_LIMIT, async (t) => {
  const world = await openWorld(t);
  const agent = await world.session('18030000-0000-4000-8000-000000000001');
  const answer = await agent.show('boom');

  assertRefused(answer, 'helper_crashed');
  const event = await onlyCrash(world, 'the agent\'s show of boom');
  assertRefused(answer, 'helper_crashed', `ev:${event.data.call}`);
});

test('#1803.2d2c18cc the standard error of a helper that died is stored with its home path and token scrubbed', TEST_LIMIT, async (t) => {
  const world = await openWorld(t);
  await world.show('secret');

  const text = world.evidence((await onlyCrash(world, 'the show of secret')).data.stderr).toString('utf8');
  assert.match(text, /dh1803 last words: read ~\/scene\.json with /);
  assert.ok(!text.includes(PERSON), 'the stored standard error still holds the home path');
  assert.ok(!text.includes(TOKEN), 'the stored standard error still holds the token');
});

test('#1803.2d2c18cc a helper that writes 10 MiB before dying leaves its last 64 KiB and one truncation note', TEST_LIMIT, async (t) => {
  const world = await openWorld(t);
  await world.show('flood');

  const lines = world.evidence((await onlyCrash(world, 'the show of flood')).data.stderr).toString('utf8').split('\n');
  const notes = lines.filter((line) => /truncated/i.test(line));
  const kept = Buffer.byteLength(lines.filter((line) => !/truncated/i.test(line)).join('\n'));
  assert.equal(notes.length, 1, `the stored standard error must hold one truncation note; it holds ${notes.length}`);
  assert.ok(kept <= STDERR_CAP && kept > STDERR_CAP - 8 * FLOOD_LINE.length, `the stored standard error must keep the last 64 KiB; it keeps ${kept} bytes`);
  assert.ok(lines.some((line) => line.startsWith('dh1803 last words')), 'the stored standard error must hold the last line the helper wrote');
});

test('#1803.d6e7ea50 a decode worker killed by a fixture file leaves the canvas core\'s event shape with the hash of the file as its call', TEST_LIMIT, async (t) => {
  const world = await openWorld(t, { env: { [DECODE_ENV]: '1' } });
  await world.show('boom');
  const canvas = await onlyCrash(world, 'the show of boom');
  const file = join(world.tmp, 'planted.mp4');
  const bytes = 'boom: a planted file that kills the decode worker';
  writeFileSync(file, bytes);
  await world.decode(file);

  const event = (await world.crashes(2)).find((held) => held.data.helper === 'decode_worker');
  assert.ok(event, 'the record holds no helper.crashed event for the decode worker the planted file killed');
  assert.deepEqual(Object.keys(event.data).sort(), Object.keys(canvas.data).sort());
  assert.equal(event.data.signal, 6);
  assert.equal(event.data.call, sha256(bytes));
});

test('#1803.92b3f288 a show that stalls the canvas core reads helper_timeout with its handle, that core is gone, and another session is answered by a fresh one', TEST_LIMIT, async (t) => {
  const world = await openWorld(t, { env: { [DEADLINE_ENV]: '5000' } });
  const [one, two] = [await world.session('18030000-0000-4000-8000-000000000001'), await world.session('18030000-0000-4000-8000-000000000002')];
  const stalled = await one.show('stall');
  const next = await two.show('plain');

  assertRefused(stalled, 'helper_timeout');
  const event = await onlyCrash(world, 'the show of stall');
  assertRefused(stalled, 'helper_timeout', `ev:${event.data.call}`);
  assertCanvasReproducer(world, event, 'stall');
  assertAnswered(next);
  const [hung, fresh] = world.started('canvas');
  assert.ok(!inProcessTable(hung.pid), `the stalled canvas core ${hung.pid} is still in the process table`);
  assert.equal(next.reply.core, fresh.pid);
});

test('#1803.6e9c3050 a helper that exits cleanly writes no event, beside one that crashed and wrote one', TEST_LIMIT, async (t) => {
  const world = await openWorld(t);
  await world.show('boom');
  const crashed = await onlyCrash(world, 'the show of boom');
  assertAnswered(await world.show('plain'));
  await world.stop();
  await world.start();

  const events = await world.crashes(1);
  assert.deepEqual(events.map((event) => event.id), [crashed.id], 'the hub\'s clean stop of the second canvas core must write no event');
});

test('#1803.4b121e22 with a canvas core that is not executable, each show reads unavailable naming the helper and the start error, and the hub keeps running', TEST_LIMIT, async (t) => {
  const program = join(import.meta.dirname, 'not-executable.txt');
  const world = await openWorld(t, { program });

  for (const name of ['plain', 'boom']) {
    const answer = await world.show(name);
    assertRefused(answer, 'unavailable', 'EACCES');
    assert.match(JSON.stringify(answer.refusal), /canvas core/i, `the answer to the show of ${name} must name the helper; it received ${answer.received}`);
    assert.ok(world.hubRuns(), `the hub's process ended after the show of ${name}`);
  }
});
