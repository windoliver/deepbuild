import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { idleFailures, plant, readerOrBlocked, readIdleRounds, removeHome, seedThirtyDayHome, unbuiltReason } from './idle-hub.mjs';

let seed;
let reader;
let blocked = unbuiltReason();

before(async () => {
  if (blocked) return;
  const read = await readerOrBlocked();
  blocked = read.blocked;
  reader = read.reader;
  if (!blocked) seed = await seedThirtyDayHome();
});
after(() => { if (seed) removeHome(seed); });

test('an idle hub with 30 days of history and every process it keeps stay within 5 wakeups, 1 ms of CPU and 2 M instructions a second at the median of 7 rounds', { timeout: 900_000 }, async (t) => {
  if (blocked) return t.skip(blocked);
  const rounds = await readIdleRounds(reader, seed, []);
  assert.deepEqual(idleFailures(rounds), [], JSON.stringify(rounds));
});

test('a planted hub that keeps one 250 ms timer that does nothing fails naming the wakeups', { timeout: 900_000 }, async (t) => {
  if (blocked) return t.skip(blocked);
  const rounds = await readIdleRounds(reader, seed, [plant('timer-250ms')]);
  assert.match(idleFailures(rounds).join('\n'), /^wakeups: /m);
});
