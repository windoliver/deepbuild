import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, FAKES, claudeSession, held, paseoSession, piSession, said, startHub, unheld } from './helpers.mjs';

async function piTurns(hub, agent, id) {
  const send = piSession(hub, agent, id);
  const start = await send('session_start', { source: 'startup' });
  const idle = await send('agent_before_settle', { outcome: 'finished' });
  const prompt = await send('input', { prompt: 'Read package.json and say the package name', source: 'interactive' });
  const call = { tool_name: 'read', tool_input: { path: 'package.json' }, tool_use_id: `call-${id.slice(0, 8)}` };
  await send('tool_call', call);
  await send('tool_result', { ...call, outcome: 'ok' });
  const worked = await send('agent_before_settle', { outcome: 'finished' }, { untilAck: true });
  return { start, idle, prompt, worked };
}

async function paseoTurn(hub, agent, id) {
  const send = paseoSession(hub, agent, id);
  await send('agent.turn.before', { turn_id: `turn-${id.slice(0, 8)}` });
  return send('agent.turn.after', { turn_id: `turn-${id.slice(0, 8)}`, outcome: 'completed' }, { untilAck: true });
}

test(`${AC2} AC2: a fake adapter declaring pi's facts and caps is held as pi is: not at its session's start or prompt, and its stop only after work`, async (t) => {
  const hub = await startHub(t);
  const claude = claudeSession(hub, '1689a001-0000-4000-8000-000000000001');
  const claudeStart = await claude('SessionStart', { source: 'startup' });
  t.diagnostic(`claude-code start: ${said(claudeStart)}`);
  assert.ok(held(claudeStart), `Claude Code's SessionStart (control) was not held for its context in this hub: ${said(claudeStart)}`);
  const claudePrompt = await claude('UserPromptSubmit', { prompt: 'Say hello', prompt_id: 'p-1689a001' });
  t.diagnostic(`claude-code prompt: ${said(claudePrompt)}`);
  assert.ok(held(claudePrompt), `Claude Code's UserPromptSubmit (control) was not held for its context in this hub: ${said(claudePrompt)}`);

  const pi = await piTurns(hub, 'pi', '1689a002-0000-4000-8000-000000000002');
  for (const step of Object.values(pi)) t.diagnostic(`pi: ${said(step)}`);
  assert.ok(unheld(pi.start), `pi's session_start (control) was held or refused: ${said(pi.start)}`);
  assert.ok(unheld(pi.idle), `pi's stop with no work (control) was held or refused: ${said(pi.idle)}`);
  assert.ok(unheld(pi.prompt), `pi's input (control) was held or refused: ${said(pi.prompt)}`);
  assert.ok(held(pi.worked), `pi's stop after a tool call ran (control) was not held: ${said(pi.worked)}`);

  const fake = await piTurns(hub, FAKES.pi, '1689a003-0000-4000-8000-000000000003');
  for (const step of Object.values(fake)) t.diagnostic(`${FAKES.pi}: ${said(step)}`);
  for (const step of Object.values(fake)) assert.equal(step.ack?.error, undefined, `the hub refused the ${step.event} hook of the fake adapter ${FAKES.pi}, registered through DEEP_HUB_TEST_FACTS: ${said(step)}`);
  assert.ok(unheld(fake.start), `the fake adapter ${FAKES.pi}, which declares pi's facts and caps, had its session_start held, unlike pi's: ${said(fake.start)}`);
  assert.ok(unheld(fake.idle), `the fake adapter ${FAKES.pi} had its stop with no work held, unlike pi's: ${said(fake.idle)}`);
  assert.ok(unheld(fake.prompt), `the fake adapter ${FAKES.pi} had its input held, unlike pi's: ${said(fake.prompt)}`);
  assert.ok(held(fake.worked), `the fake adapter ${FAKES.pi}, which declares pi's facts and caps, had its stop after a tool call ran let go unheld, unlike pi's: ${said(fake.worked)}`);
});

test(`${AC2} AC2: a fake adapter declaring paseo's facts and caps has its stop held with no work in the turn, as paseo's is`, async (t) => {
  const hub = await startHub(t);
  const claude = claudeSession(hub, '1689b001-0000-4000-8000-000000000004');
  const claudeStart = await claude('SessionStart', { source: 'startup' });
  t.diagnostic(`claude-code start: ${said(claudeStart)}`);
  const claudeStop = await claude('Stop', { stop_hook_active: false, last_assistant_message: 'Nothing to do here.' }, { untilAck: true });
  t.diagnostic(`claude-code stop: ${said(claudeStop)}`);
  assert.ok(unheld(claudeStop), `Claude Code's stop with no work (control) was held or refused: ${said(claudeStop)}`);

  const paseo = await paseoTurn(hub, 'paseo', '1689b002-0000-4000-8000-000000000005');
  t.diagnostic(`paseo: ${said(paseo)}`);
  assert.ok(held(paseo), `paseo's turn end with no work (control) was not held: ${said(paseo)}`);

  const fake = await paseoTurn(hub, FAKES.paseo, '1689b003-0000-4000-8000-000000000006');
  t.diagnostic(`${FAKES.paseo}: ${said(fake)}`);
  assert.equal(fake.ack?.error, undefined, `the hub refused the agent.turn.after hook of the fake adapter ${FAKES.paseo}, registered through DEEP_HUB_TEST_FACTS: ${said(fake)}`);
  assert.ok(held(fake), `the fake adapter ${FAKES.paseo}, which declares paseo's facts and caps, had its turn end with no work let go unheld, unlike paseo's: ${said(fake)}`);
});
