import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, FAKE, STOP_TIMEOUT_S, codexShaped, heldFor, refused, shown, startHub, workedStop } from './helpers.mjs';

const BOUND_MS = STOP_TIMEOUT_S * 1000 - 5000;

test(`${AC2} AC2: a fake adapter with Codex's facts and parts has its stop after work held up to 5 s before Codex's installed Stop entry timeout, as Codex's is`, async (t) => {
  const hub = await startHub(t);
  const codex = await workedStop(hub, codexShaped(hub, 'codex'));
  assert.equal(codex.refused, undefined, `the hub refused Codex's SessionStart: ${shown(hub, codex.refused)}`);
  t.diagnostic(`codex stop: ${shown(hub, codex.stop)}`);
  assert.ok(heldFor(codex.stop, BOUND_MS), `Codex's stop after a tool call ran (control) was not held ${BOUND_MS} ms from when the hub took it, 5 s before its ${STOP_TIMEOUT_S} s Stop entry: ${shown(hub, codex.stop)}`);

  const fake = await workedStop(hub, codexShaped(hub, FAKE));
  assert.equal(fake.refused, undefined, `the hub refused the SessionStart of the fake adapter ${FAKE}, registered through DEEP_HUB_TEST_FACTS: ${shown(hub, fake.refused)}`);
  t.diagnostic(`${FAKE} stop: ${shown(hub, fake.stop)}`);
  assert.equal(refused(fake.stop), false, `the hub refused the Stop of the fake adapter ${FAKE}: ${shown(hub, fake.stop)}`);
  assert.ok(heldFor(fake.stop, BOUND_MS), `the fake adapter ${FAKE}, which declares Codex's facts and parts, did not have its stop after work held ${BOUND_MS} ms from when the hub took it, 5 s before Codex's ${STOP_TIMEOUT_S} s Stop entry, unlike Codex's: ${shown(hub, fake.stop)}`);
});
