import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { CLAUDE_CODE, CODEX, ID, QUILLMERE, TOOL_TIMEOUT_S, cleanup, makeWorld, sessionThatAsks, shown, stands, startHub, statusOf } from './helpers.mjs';

after(cleanup);

test(`${ID} AC2: a fake adapter declaring Codex's facts and parts has its unanswered deep_ask say still waiting before the tool_timeout_sec Codex gives DeepBuild's MCP server, as Codex's does`, { timeout: 300_000 }, async () => {
  const w = makeWorld();
  await startHub(w);

  const [real, fake, claude] = await Promise.all([CODEX, QUILLMERE, CLAUDE_CODE].map((a) => sessionThatAsks(w, a)));

  stands(real.beforeToolTimeout && statusOf(real) === 'waiting', `Codex's unanswered deep_ask must say still waiting before its ${TOOL_TIMEOUT_S} s tool_timeout_sec: ${shown(real)}`);
  stands(!claude.beforeToolTimeout && statusOf(claude) === 'waiting', `Claude Code's unanswered deep_ask must wait out its own 40 s, which Codex's tool_timeout_sec doesn't shorten, then say still waiting: ${shown(claude)}`);

  assert.ok(fake.beforeToolTimeout, `${ID} ${QUILLMERE.name}: its unanswered deep_ask must reply before the ${TOOL_TIMEOUT_S} s tool_timeout_sec Codex gives DeepBuild's MCP server, as Codex's did, not wait out Claude Code's 40 s; ${shown(fake)}`);
  assert.equal(statusOf(fake), 'waiting', `${ID} ${QUILLMERE.name}: its unanswered deep_ask must say still waiting, as Codex's did; ${shown(fake)}`);
});
