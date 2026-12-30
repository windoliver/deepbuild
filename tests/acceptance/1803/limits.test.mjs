import assert from 'node:assert/strict';
import test from 'node:test';
import { DEADLINE_ENV, TEST_LIMIT, assertAnswered, assertRefused, assertStarts, assertWithin, onlyCrash, openWorld } from './helpers.mjs';

test('#1803.848c00fc a different call sent after the crash is answered by a fresh helper within 2 s', TEST_LIMIT, async (t) => {
  const world = await openWorld(t);
  await world.show('boom');
  const other = await world.show('plain');

  await onlyCrash(world, 'the show of boom');
  assertAnswered(other);
  assert.equal(other.reply.core, world.started('canvas')[1]?.pid, 'the different call must be answered by a second canvas core');
  assertWithin(t, 2000, other);
});

test('#1803.ac9ad2c8 the stalled call sent again is refused within 1 s, naming the first event, and no second helper starts', TEST_LIMIT, async (t) => {
  const world = await openWorld(t, { env: { [DEADLINE_ENV]: '5000' } });
  await world.show('stall');
  const first = (await world.crashes(1))[0];
  const again = await world.show('stall');

  const events = await world.crashes(1);
  assert.equal(events.length, 1, `the second show of stall must hold no second helper; the record names ${events.map((event) => event.id).join(' and ') || 'no event'}`);
  assertRefused(again, 'helper_crashed', first.id);
  assertStarts(world, 1, 'after the stalled call was sent twice');
  assertWithin(t, 1000, again);
});
