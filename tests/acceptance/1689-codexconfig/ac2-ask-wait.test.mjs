import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, FAKE, TOOL_TIMEOUT_S, askLeftWaiting, codexShaped, shown, startHub } from './helpers.mjs';

const WAIT_S = TOOL_TIMEOUT_S - 5;
const ASK_WAIT_S = 40;
const LATE_MS = 25_000;

test(`${AC2} AC2: a fake adapter with Codex's facts and parts has deep_ask say still waiting by the tool_timeout_sec Codex gives DeepBuild's MCP server, as Codex's does, not after Claude Code's ${ASK_WAIT_S} s`, async (t) => {
  const hub = await startHub(t);
  const codex = await askLeftWaiting(t, hub, codexShaped(hub, 'codex'), LATE_MS);
  assert.equal(codex.refused, undefined, `the hub refused Codex's SessionStart: ${shown(hub, codex.refused)}`);
  t.diagnostic(`codex deep_ask: ${shown(hub, codex.returned)}`);
  assert.notEqual(codex.returned, undefined, `Codex's deep_ask (control) was still open ${LATE_MS} ms after it was called, past the ${WAIT_S} s its ${TOOL_TIMEOUT_S} s tool_timeout_sec leaves it`);
  assert.equal(codex.returned.reply?.result?.status, 'waiting', `Codex's deep_ask (control) did not return still waiting: ${shown(hub, codex.returned)}`);

  const fake = await askLeftWaiting(t, hub, codexShaped(hub, FAKE), LATE_MS);
  assert.equal(fake.refused, undefined, `the hub refused the SessionStart of the fake adapter ${FAKE}, registered through DEEP_HUB_TEST_FACTS: ${shown(hub, fake.refused)}`);
  t.diagnostic(`${FAKE} deep_ask: ${shown(hub, fake.returned)}`);
  assert.notEqual(fake.returned, undefined, `the fake adapter ${FAKE}, which declares Codex's facts and parts, had its deep_ask still open ${LATE_MS} ms after it was called, past the ${WAIT_S} s Codex's ${TOOL_TIMEOUT_S} s tool_timeout_sec leaves it, unlike Codex's`);
  assert.equal(fake.returned.reply?.result?.status, 'waiting', `the fake adapter ${FAKE}'s deep_ask did not return still waiting: ${shown(hub, fake.returned)}`);
});
