import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, allEvents, claudeShaped, codexShaped, FAKES, promptOf, shown, startHub, untilRecorded } from './helpers.mjs';

const SUBAGENT = { agent_id: 'agent-7f3c2a91', agent_type: 'explorer' };

async function fromOf(hub, s, text, extra) {
  const said = await s.prompts(text, extra);
  assert.equal(said.ack?.error, undefined, `the hub refused ${s.agent}'s UserPromptSubmit: ${shown(hub, said)}`);
  const ask = await untilRecorded(hub, promptOf(text), 30_000);
  if (!ask) throw Error(`BLOCKED: ${s.agent}'s prompt "${text}" was not recorded as a user.ask within 30 s: ${shown(hub, (await allEvents(hub)).filter((e) => e.kind === 'user.ask').map((e) => e.data))}`);
  return ask.data?.from;
}

test(`${AC2} AC2: a fake adapter with Codex's facts and parts has a prompt carrying an agent_id recorded as its subagent's, as Codex's is, while one with Claude Code's facts and parts does not, as Claude Code's is not`, async (t) => {
  const hub = await startHub(t);
  const codex = codexShaped(hub, 'codex');
  await codex.starts();
  assert.notEqual(await fromOf(hub, codex, 'Rename the shop package (codex person).'), 'subagent', "Codex's own prompt, with no agent_id, was recorded as a subagent's");
  assert.equal(await fromOf(hub, codex, 'List the files under src (codex subagent).', SUBAGENT), 'subagent', "Codex's prompt carrying an agent_id was not recorded as its subagent's, as it is at the base");

  const claude = claudeShaped(hub, FAKES.claude.name);
  await claude.starts();
  const claudeFrom = await fromOf(hub, claude, 'List the files under src (claude-shaped subagent).', SUBAGENT);
  t.diagnostic(`${FAKES.claude.name}: ${claudeFrom}`);
  assert.notEqual(claudeFrom, 'subagent', `the fake adapter ${FAKES.claude.name}, with Claude Code's facts and parts, had a prompt carrying an agent_id recorded as a subagent's, unlike Claude Code`);

  const fake = codexShaped(hub, FAKES.codex.name);
  const started = await fake.starts();
  assert.equal(started.ack?.error, undefined, `the hub refused the SessionStart of the fake adapter ${FAKES.codex.name}, registered through DEEP_HUB_TEST_FACTS: ${shown(hub, started)}`);
  assert.notEqual(await fromOf(hub, fake, 'Rename the shop package (fake person).'), 'subagent', `the fake adapter ${FAKES.codex.name}'s own prompt, with no agent_id, was recorded as a subagent's`);
  const fakeFrom = await fromOf(hub, fake, 'List the files under src (fake subagent).', SUBAGENT);
  t.diagnostic(`${FAKES.codex.name}: ${fakeFrom}`);
  assert.equal(fakeFrom, 'subagent', `the fake adapter ${FAKES.codex.name}, with Codex's facts and parts, had a prompt carrying an agent_id recorded as from ${JSON.stringify(fakeFrom)}, not its subagent's as Codex's is`);
});
