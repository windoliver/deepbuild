import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, FAKE, allEvents, answersIn, askedEndedAnswered, asksOf, claudeShaped, codexShaped, fire, onTask, recorded, shown, started, startHub } from './helpers.mjs';

test(`${AC2} AC2: a fake adapter with Codex's facts and caps (wakeIdle false) has your answer to its ended session's ask wait on its task, as Codex's does, where Claude Code's does not`, async (t) => {
  const hub = await startHub(t);
  const codex = await askedEndedAnswered(t, hub, codexShaped(hub, 'codex'));
  assert.equal(codex.refused, undefined, `the hub refused Codex's SessionStart: ${shown(hub, codex.refused)}`);
  const claude = await askedEndedAnswered(t, hub, claudeShaped(hub, 'claude-code'));
  assert.equal(claude.refused, undefined, `the hub refused Claude Code's SessionStart: ${shown(hub, claude.refused)}`);
  const fake = await askedEndedAnswered(t, hub, codexShaped(hub, FAKE));
  assert.equal(fake.refused, undefined, `the hub refused the hook of the fake adapter ${FAKE}, registered through DEEP_HUB_TEST_FACTS: ${shown(hub, fake.refused)}`);
  const codexWaits = await recorded(hub, (e) => onTask(e, codex.ask), 10_000);
  const fakeWaits = await recorded(hub, (e) => onTask(e, fake.ask), 10_000);
  const record = await allEvents(hub);
  const outcomes = (ask) => shown(hub, record.filter((e) => e.kind === 'delivery.outcome' && String(e.data?.delivery ?? '').includes(ask)).map((e) => e.data));
  t.diagnostic(`codex: ${outcomes(codex.ask)}; claude-code: ${outcomes(claude.ask)}; ${FAKE}: ${outcomes(fake.ask)}`);
  assert.ok(codexWaits, `Codex's ended session's answer to ask:${codex.ask} was not recorded as waiting on its task: ${outcomes(codex.ask)}`);
  assert.equal(record.some((e) => onTask(e, claude.ask)), false, `Claude Code's ended session's answer to ask:${claude.ask} was recorded as waiting on its task: ${outcomes(claude.ask)}`);
  assert.ok(fakeWaits, `the fake adapter ${FAKE}, whose caps say no answer wakes its idle session (wakeIdle false), had its ended session's answer to ask:${fake.ask} not wait on its task, unlike Codex's: ${outcomes(fake.ask)}`);
});

test(`${AC2} AC2: a fake adapter with Codex's facts (which map SubagentStart) has a prompt carrying an agent_id recorded as its subagent's, as Codex's is, and its own prompt as yours`, async (t) => {
  const hub = await startHub(t);
  const check = async (s) => {
    const run = await started(t, hub, s);
    assert.equal(run.refused, undefined, `the hub refused ${s.agent}'s SessionStart: ${shown(hub, run.refused)}`);
    const own = `Make the header green (${s.id.slice(0, 8)}).`;
    const child = `Check the header's contrast (${s.id.slice(0, 8)}).`;
    await fire(hub, s, run.ppid, 'UserPromptSubmit', s.typed(own));
    await fire(hub, s, run.ppid, 'UserPromptSubmit', { ...s.typed(child), agent_id: `agent-${s.id.slice(0, 8)}`, agent_type: 'worker' });
    const record = await recorded(hub, (e) => e.kind === 'user.ask' && e.data?.text === child && JSON.stringify(e).includes(s.id), 15_000).then(() => allEvents(hub));
    return { own: asksOf(record, s, own).map((e) => e.data?.from), child: asksOf(record, s, child).map((e) => e.data?.from) };
  };
  const codex = await check(codexShaped(hub, 'codex'));
  t.diagnostic(`codex: ${JSON.stringify(codex)}`);
  assert.deepEqual(codex.child, ['subagent'], `Codex's prompt carrying an agent_id was not recorded once as its subagent's: ${JSON.stringify(codex)}`);
  assert.notDeepEqual(codex.own, ['subagent'], `Codex's own prompt was recorded as its subagent's: ${JSON.stringify(codex)}`);
  const fake = await check(codexShaped(hub, FAKE));
  t.diagnostic(`${FAKE}: ${JSON.stringify(fake)}`);
  assert.deepEqual(fake.child, ['subagent'], `the fake adapter ${FAKE}, whose facts map SubagentStart as Codex's do, had its prompt carrying an agent_id not recorded as its subagent's, unlike Codex's: ${JSON.stringify(fake)}`);
  assert.deepEqual(fake.own, codex.own, `the fake adapter ${FAKE}'s own prompt was recorded unlike Codex's: ${JSON.stringify({ fake, codex })}`);
});

test(`${AC2} AC2: a fake adapter with Codex's facts and caps (rewrite false) gets no answers written into a question card's input, as Codex gets none, where Claude Code does`, async (t) => {
  const hub = await startHub(t);
  const card = async (s, tool) => {
    const run = await started(t, hub, s);
    assert.equal(run.refused, undefined, `the hub refused ${s.agent}'s SessionStart: ${shown(hub, run.refused)}`);
    await fire(hub, s, run.ppid, 'UserPromptSubmit', s.typed('Make the header match the brand.'));
    return fire(hub, s, run.ppid, 'PreToolUse', { tool_name: tool, tool_input: { questions: [] }, tool_use_id: s.call() });
  };
  const claude = await card(claudeShaped(hub, 'claude-code'), 'AskUserQuestion');
  t.diagnostic(`claude-code: ${shown(hub, claude)}`);
  assert.deepEqual(answersIn(claude), {}, `Claude Code's AskUserQuestion card was not answered through its input: ${shown(hub, claude)}`);
  const codex = await card(codexShaped(hub, 'codex'), 'request_user_input');
  t.diagnostic(`codex: ${shown(hub, codex)}`);
  assert.equal(codex.ack?.error, undefined, `the hub refused Codex's PreToolUse: ${shown(hub, codex)}`);
  assert.equal(answersIn(codex), undefined, `Codex's request_user_input card was answered through its input: ${shown(hub, codex)}`);
  for (const tool of ['request_user_input', 'AskUserQuestion']) {
    const fake = await card(codexShaped(hub, FAKE), tool);
    t.diagnostic(`${FAKE} ${tool}: ${shown(hub, fake)}`);
    assert.equal(fake.ack?.error, undefined, `the hub refused the PreToolUse of the fake adapter ${FAKE}, registered through DEEP_HUB_TEST_FACTS: ${shown(hub, fake)}`);
    assert.equal(answersIn(fake), undefined, `the fake adapter ${FAKE}, whose caps say no PreToolUse reply rewrites a call's input (rewrite false), had its ${tool} card answered through its input, unlike Codex's: ${shown(hub, fake)}`);
  }
});
