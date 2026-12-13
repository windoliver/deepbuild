import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, AGENTS_RULE, anywhereInReply, CLAUDE_RULE, FAKES, shown, startHub, startedClaudeShaped, startedCodexShaped, toldAtStart } from './helpers.mjs';

function sentAsItsAgentLoads(hub, who, called, given, loadsItself) {
  assert.equal(called.ack?.error, undefined, `the hub refused ${who}'s SessionStart: ${shown(hub, called)}`);
  assert.ok(toldAtStart(called).includes(given), `${who}'s SessionStart reply did not carry the rule \`${given}\`, from a file its agent does not load itself: ${shown(hub, called)}`);
  assert.equal(anywhereInReply(called, loadsItself), false, `${who}'s SessionStart reply carried the rule \`${loadsItself}\`, from a file its agent loads itself: ${shown(hub, called)}`);
}

test(`${AC2} AC2: a fake adapter with Codex's facts and parts is sent at its start the rule from CLAUDE.md and not the one from AGENTS.md, which Codex loads itself, as Codex is`, async (t) => {
  const hub = await startHub(t);
  const codex = await startedCodexShaped(hub, 'codex');
  t.diagnostic(`codex: ${shown(hub, codex)}`);
  sentAsItsAgentLoads(hub, 'Codex', codex, CLAUDE_RULE, AGENTS_RULE);
  const fake = await startedCodexShaped(hub, FAKES.codexCopy.name);
  t.diagnostic(`${FAKES.codexCopy.name}: ${shown(hub, fake)}`);
  sentAsItsAgentLoads(hub, `the fake adapter ${FAKES.codexCopy.name}, with Codex's facts and parts,`, fake, CLAUDE_RULE, AGENTS_RULE);
});

test(`${AC2} AC2: a fake adapter with Claude Code's facts and parts is sent at its start the rule from AGENTS.md and not the one from CLAUDE.md, which Claude Code loads itself, as Claude Code is`, async (t) => {
  const hub = await startHub(t);
  const claude = await startedClaudeShaped(hub, 'claude-code');
  t.diagnostic(`claude-code: ${shown(hub, claude)}`);
  sentAsItsAgentLoads(hub, 'Claude Code', claude, AGENTS_RULE, CLAUDE_RULE);
  const fake = await startedClaudeShaped(hub, FAKES.claudeCopy.name);
  t.diagnostic(`${FAKES.claudeCopy.name}: ${shown(hub, fake)}`);
  sentAsItsAgentLoads(hub, `the fake adapter ${FAKES.claudeCopy.name}, with Claude Code's facts and parts,`, fake, AGENTS_RULE, CLAUDE_RULE);
});
