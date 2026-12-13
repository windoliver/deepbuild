import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, claudeCodeSession, codexSetUpHub, codexShapedSession, FAKE, stampedAsk, TOOL_TIMEOUT_S, unansweredAsk } from './helpers.mjs';

const CODEX_WAIT_MS = TOOL_TIMEOUT_S * 1000 - 5000;

test(`${AC2} AC2: a fake adapter with Codex's facts and parts has an unanswered deep_ask say it is still waiting 5 s before the tool_timeout_sec Codex gives DeepBuild's MCP server, as Codex's does, while Claude Code's waits past it`, { timeout: 600_000 }, async (t) => {
  const hub = await codexSetUpHub(t);
  const stamped = [];
  for (const session of [codexShapedSession(hub, 'codex'), claudeCodeSession(hub), codexShapedSession(hub, FAKE)]) stamped.push(await stampedAsk(hub, session));
  const [codex, claude, fake] = await Promise.all(stamped.map((ask) => unansweredAsk(hub, ask)));
  for (const [who, got] of [['codex', codex], ['claude-code', claude], [FAKE, fake]]) t.diagnostic(`${who}: ${(got.ms / 1000).toFixed(1)} s, ${got.raw}`);
  const saidWaiting = (who, got) => assert.equal(got.result?.status, 'waiting', `${who}'s unanswered deep_ask must return that it is still waiting: ${got.raw}`);
  saidWaiting('codex', codex);
  assert.ok(codex.ms >= CODEX_WAIT_MS - 1500 && codex.ms < TOOL_TIMEOUT_S * 1000, `codex's unanswered deep_ask returned after ${(codex.ms / 1000).toFixed(1)} s; with tool_timeout_sec = ${TOOL_TIMEOUT_S} it must say still waiting at ${CODEX_WAIT_MS / 1000} s, before ${TOOL_TIMEOUT_S} s`);
  saidWaiting('claude-code', claude);
  assert.ok(claude.ms >= TOOL_TIMEOUT_S * 1000, `claude-code's unanswered deep_ask returned after ${(claude.ms / 1000).toFixed(1)} s; Codex's tool_timeout_sec is not Claude Code's, so it must wait past ${TOOL_TIMEOUT_S} s`);
  saidWaiting(FAKE, fake);
  assert.ok(fake.ms >= CODEX_WAIT_MS - 1500 && fake.ms < TOOL_TIMEOUT_S * 1000, `${FAKE}'s unanswered deep_ask returned after ${(fake.ms / 1000).toFixed(1)} s; with Codex's facts and parts it must say still waiting at ${CODEX_WAIT_MS / 1000} s, before Codex's tool_timeout_sec of ${TOOL_TIMEOUT_S} s, as codex's did after ${(codex.ms / 1000).toFixed(1)} s`);
});
