import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { test } from 'node:test';
import { AC2, codexShaped, eventsOf, FAKES, hook, promptsOf, shown, startHub } from './helpers.mjs';

const CHILD = 'Read the parser and list its exported names.';
const childOf = (prompts) => prompts.find((e) => JSON.stringify(e.data ?? {}).includes(CHILD));

async function codexChildPrompt(hub, agent) {
  const s = codexShaped(hub, agent);
  const said = [await s.fire('SessionStart'), await s.fire('UserPromptSubmit', { prompt: 'Fix the parser.' }), await s.fire('UserPromptSubmit', { prompt: CHILD, agent_id: 'child-0001', agent_type: 'explorer' })];
  const prompts = promptsOf(await eventsOf(hub, s.id));
  return { said, prompts, child: childOf(prompts) };
}

async function claudeChildPrompt(hub) {
  const id = randomUUID();
  const p = (event, extra = {}) => ({ session_id: id, transcript_path: join(hub.home, `${id}.jsonl`), cwd: hub.work, hook_event_name: event, permission_mode: 'default', ...extra });
  const said = [await hook(hub, 'claude-code', 'SessionStart', p('SessionStart', { source: 'startup' })), await hook(hub, 'claude-code', 'UserPromptSubmit', p('UserPromptSubmit', { prompt: CHILD, prompt_id: `p-${id}`, agent_id: 'child-0002' }))];
  const prompts = promptsOf(await eventsOf(hub, id));
  return { said, prompts, child: childOf(prompts) };
}

const accepted = (said) => said.every((s) => s.ack !== null && s.ack?.error === undefined);

test(`${AC2} AC2: a fake adapter with Codex's facts and parts has a subagent's prompt, which names the root's session and an agent_id, recorded as from a subagent, as Codex's is, while Claude Code's prompt with an agent_id is not`, async (t) => {
  const hub = await startHub(t);
  const codex = await codexChildPrompt(hub, 'codex');
  t.diagnostic(`codex: ${shown(hub, codex)}`);
  assert.ok(accepted(codex.said), `the hub refused a hook of Codex's: ${shown(hub, codex.said)}`);
  assert.equal(codex.child?.data?.from, 'subagent', `Codex's subagent prompt was not recorded from a subagent: ${shown(hub, codex.prompts)}`);
  const claude = await claudeChildPrompt(hub);
  t.diagnostic(`claude-code: ${shown(hub, claude)}`);
  assert.ok(accepted(claude.said), `the hub refused a hook of Claude Code's: ${shown(hub, claude.said)}`);
  assert.notEqual(claude.child?.data?.from, 'subagent', `Claude Code's prompt carrying an agent_id was recorded from a subagent, which only Codex's facts say of such a prompt: ${shown(hub, claude.prompts)}`);
  const fake = await codexChildPrompt(hub, FAKES.codexCopy.name);
  t.diagnostic(`${FAKES.codexCopy.name}: ${shown(hub, fake)}`);
  assert.ok(accepted(fake.said), `the hub refused a hook of the fake adapter ${FAKES.codexCopy.name}, registered through DEEP_HUB_TEST_FACTS: ${shown(hub, fake.said)}`);
  assert.ok(fake.child, `the fake adapter ${FAKES.codexCopy.name}'s subagent prompt was not recorded at all: ${shown(hub, fake.prompts)}`);
  assert.equal(fake.child.data?.from, 'subagent', `the fake adapter ${FAKES.codexCopy.name}, with Codex's facts and parts, had its subagent's prompt recorded as the root's, unlike Codex: ${shown(hub, fake.prompts)}`);
});
