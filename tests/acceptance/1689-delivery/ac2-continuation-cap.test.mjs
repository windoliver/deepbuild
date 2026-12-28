import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, FAKES, FAKE_CAP, claudeShaped, sentBack, sentBackInARow, shown, startHub } from './helpers.mjs';

test(`${AC2} AC2: a fake adapter with Claude Code's facts and caps but continuation.cap ${FAKE_CAP} has its third send-back in a row go by its next prompt at its own cap, while Claude Code's third is sent back under its cap of 8`, async (t) => {
  const hub = await startHub(t);
  const claude = await sentBackInARow(hub, claudeShaped(hub, 'claude-code'), FAKE_CAP + 1);
  t.diagnostic(`claude-code: ${shown(hub, claude)}`);
  assert.equal(claude.refused, undefined, `the hub refused Claude Code's SessionStart: ${shown(hub, claude.refused)}`);
  for (const [i, { reason, stop }] of claude.stops.entries()) {
    assert.equal(sentBack(stop, reason), true, `Claude Code's stop ${i + 1} in a row, under its cap of 8, was not sent back with "${reason}": ${shown(hub, stop)}`);
  }
  const fake = await sentBackInARow(hub, claudeShaped(hub, FAKES.capped), FAKE_CAP + 1);
  t.diagnostic(`${FAKES.capped}: ${shown(hub, fake)}`);
  assert.equal(fake.refused, undefined, `the hub refused the hook of the fake adapter ${FAKES.capped}, registered through DEEP_HUB_TEST_FACTS: ${shown(hub, fake.refused)}`);
  for (const [i, { reason, stop }] of fake.stops.slice(0, FAKE_CAP).entries()) {
    assert.equal(sentBack(stop, reason), true, `the fake adapter ${FAKES.capped}'s stop ${i + 1} in a row, within its cap of ${FAKE_CAP}, was not sent back with "${reason}": ${shown(hub, stop)}`);
  }
  const past = fake.stops[FAKE_CAP];
  assert.equal(past.stop.reply?.exit, 0, `the fake adapter ${FAKES.capped}'s stop ${FAKE_CAP + 1} did not end with exit 0: ${shown(hub, past.stop)}`);
  assert.equal(sentBack(past.stop, past.reason), false, `the fake adapter ${FAKES.capped}, whose facts say continuation.cap ${FAKE_CAP}, had its stop ${FAKE_CAP + 1} in a row sent back past its own cap, read from Claude Code's facts instead: ${shown(hub, past.stop)}`);
  assert.equal(sentBack(fake.next, past.reason), true, `the fake adapter ${FAKES.capped}'s send-back past its cap, "${past.reason}", did not go with its next prompt: ${shown(hub, fake.next)}`);
});
