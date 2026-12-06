import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, codexSession, FAKES, held, QUESTIONS, said, startHub, unheld } from './helpers.mjs';

const FAKE = FAKES.codexCopy.name;

async function askedTwice(hub, agent, id) {
  const session = codexSession(hub, agent, id);
  const tag = id.slice(0, 8);
  await session('SessionStart', { source: 'startup' });
  await session('UserPromptSubmit', { prompt: 'Pick the button colour with me' });
  const own = await session('PreToolUse', { tool_name: 'request_user_input', tool_input: { questions: QUESTIONS }, tool_use_id: `call-${tag}-1` }, { untilAck: true });
  const other = await session('PreToolUse', { tool_name: 'AskUserQuestion', tool_input: { questions: QUESTIONS }, tool_use_id: `call-${tag}-2` });
  return { own, other };
}

test(`${AC2} AC2: a fake adapter with Codex's facts and parts has its request_user_input call held as a question card by its own facts' questionTools, as Codex's is, and Claude Code's question tool not`, async (t) => {
  const hub = await startHub(t);
  const codex = await askedTwice(hub, 'codex', 'abababab-1689-4d00-8000-000000000007');
  t.diagnostic(`codex request_user_input: ${said(codex.own)}`);
  t.diagnostic(`codex AskUserQuestion: ${said(codex.other)}`);
  assert.ok(held(codex.own), `Codex's request_user_input call was not held as a question card: ${said(codex.own)}`);
  assert.ok(unheld(codex.other), `Codex's AskUserQuestion call, a tool Codex's facts name no question, was held: ${said(codex.other)}`);
  const fake = await askedTwice(hub, FAKE, 'cdcdcdcd-1689-4d00-8000-000000000008');
  t.diagnostic(`${FAKE} request_user_input: ${said(fake.own)}`);
  t.diagnostic(`${FAKE} AskUserQuestion: ${said(fake.other)}`);
  assert.ok(fake.own.ack !== null && fake.own.ack.error === undefined, `the hub refused the hook of the fake adapter ${FAKE}, registered through DEEP_HUB_TEST_FACTS: ${said(fake.own)}`);
  assert.ok(held(fake.own), `the fake adapter ${FAKE}, with Codex's facts (questionTools request_user_input) and parts, had its request_user_input call let through unheld, not held as a question card as Codex's is: ${said(fake.own)}`);
  assert.ok(unheld(fake.other), `the fake adapter ${FAKE}, with Codex's facts, had its AskUserQuestion call held as a question card by another agent's facts: ${said(fake.other)}`);
});
