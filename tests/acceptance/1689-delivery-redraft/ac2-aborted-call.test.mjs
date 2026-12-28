import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, FAKES, abortedAfterAnswer, piShaped, placedAnswer, shown, startHub } from './helpers.mjs';

test(`${AC2} AC2: a fake adapter with pi's facts and caps (steer and startTurn) has the answer its stopped deep_ask returned unread handed to its own waiter at session.stop_waiting, as pi's is`, async (t) => {
  const hub = await startHub(t);
  const pi = await abortedAfterAnswer(t, hub, piShaped(hub, 'pi'));
  t.diagnostic(`pi: ${shown(hub, pi)}`);
  assert.equal(pi.refused, undefined, `the hub refused pi's session_start: ${shown(hub, pi.refused)}`);
  assert.equal(placedAnswer(pi.placed, pi.ask), true, `pi's waiter was not handed ask:${pi.ask}'s answer within 15 s of its deep_ask being stopped: ${shown(hub, pi.placed)}`);
  const fake = await abortedAfterAnswer(t, hub, piShaped(hub, FAKES.places));
  t.diagnostic(`${FAKES.places}: ${shown(hub, fake)}`);
  assert.equal(fake.refused, undefined, `the hub refused the hook of the fake adapter ${FAKES.places}, registered through DEEP_HUB_TEST_FACTS: ${shown(hub, fake.refused)}`);
  assert.equal(placedAnswer(fake.placed, fake.ask), true, `the fake adapter ${FAKES.places}, which declares steer and startTurn, had ask:${fake.ask}'s answer, returned to a deep_ask it stopped, left on its row instead of handed to its waiter within 15 s, unlike pi's: ${shown(hub, fake.placed)}`);
});
