import assert from 'node:assert/strict';
import { test } from 'node:test';
import { criterion, findings, lines, nextStop, onApp, phase, said, sentBack, session, starts, surface } from './spike.mjs';

const HELD = '#80.373518b6';
const WAKE = '#80.6231c088';
const TYPED = '#80.9492ec1f';
const CAP = '#80.9b528e55';

test(`${HELD} a stop held while its check runs reaches the agent with its reason, in the Claude desktop app and Codex Desktop`, () => {
  const entry = criterion(HELD);
  for (const name of ['claude-desktop', 'codex-desktop']) {
    surface(name);
    const [f] = findings(entry, name);
    const { reply } = sentBack(f);
    assert.ok(reply.checkMs > 0, `${name}: Stop ${f.invocation} was not held by a check`);
    if (name !== 'claude-desktop') continue;
    const fed = lines(f.transcript).filter((e) => e.session === f.session && e.event === 'user');
    assert.ok(fed.some((e) => String(e.payload?.message?.content).startsWith('Stop hook feedback:') && String(e.payload.message.content).includes(reply.reply.reason)),
      `claude-desktop: the transcript holds no Stop hook feedback with the reason of ${f.invocation}`);
  }
});

test(`${WAKE} an idle interactive Claude Code session, never claude -p, wakes on an answer in the terminal and in the desktop app`, () => {
  const entry = criterion(WAKE);
  for (const name of ['claude-terminal', 'claude-desktop']) {
    surface(name);
    const [f] = findings(entry, name);
    if (f.result !== 'woke') assert.fail(`INCONCLUSIVE: ${name} did not wake (${f.result}); its fallback's delay is not shown by a log`);
    const all = session(f);
    const start = phase(all, f.invocation, 'start');
    const exit = phase(all, f.invocation, 'exit');
    assert.equal(start?.role, 'waiter', `${name}: ${f.invocation} is no background waiter`);
    assert.equal(exit?.exit, 2, `${name}: waiter ${f.invocation} never woke the session`);
    if (name === 'claude-terminal') assert.ok(Array.isArray(start.agentArgv) && !start.agentArgv.some((a) => a === '-p' || a === '--print'), 'claude-terminal: the session ran as claude -p or its argv is unknown');
    else assert.equal(start.entrypoint, 'claude-desktop', 'claude-desktop: the waiter did not run in the desktop app');
    const before = starts(all).filter((e) => e.at < exit.at).at(-1);
    assert.equal(before?.event, 'Stop', `${name}: the session was not idle when the answer came`);
    assert.notEqual(phase(all, before.invocation, 'reply')?.reply?.decision, 'block', `${name}: the turn before the answer had not ended`);
    const wake = starts(all).find((e) => e.at > exit.at);
    assert.equal(wake?.event, 'UserPromptSubmit', `${name}: nothing started a turn after the answer`);
    assert.ok(String(wake.payload?.prompt).startsWith('<task-notification>') && wake.payload.prompt.includes(exit.stderr), `${name}: the turn after the answer was a typed prompt, not the waiter's`);
    assert.equal(said(nextStop(all, wake.at)), exit.nonce, `${name}: the woken turn doesn't answer with ${exit.nonce}`);
  }
});

test(`${TYPED} a message typed while a tool call runs shows up as an ask at the next hook`, () => {
  const entry = criterion(TYPED);
  assert.ok(entry.findings?.length, 'BLOCKED: no finding for a typed message');
  for (const f of entry.findings) {
    surface(f.surface);
    const typed = lines(f.transcript).find((e) => e.session === f.session && e.event === 'queue-operation' && e.payload?.operation === 'enqueue' && e.at === f.typedAt);
    assert.ok(typed, `${f.surface}: the transcript holds no message typed at ${f.typedAt}`);
    assert.equal(Date.parse(typed.payload.timestamp), typed.at, `${f.surface}: the transcript's own time ${typed.payload.timestamp} is not ${typed.at}`);
    const text = typed.payload.content;
    const hooks = starts(session(f));
    onApp(f, hooks.find((e) => e.invocation === f.invocation));
    assert.equal(hooks.filter((e) => e.at <= f.typedAt).at(-1)?.event, 'PreToolUse', `${f.surface}: the message was not typed while a tool call ran`);
    const next = hooks.find((e) => e.at > f.typedAt);
    assert.equal(next?.invocation, f.invocation, `${f.surface}: ${f.invocation} is not the next hook after the message`);
    assert.notEqual(next.event, 'UserPromptSubmit', `${f.surface}: the message came as a new prompt, not as an ask`);
    const all = session(f);
    assert.ok(all.some((e) => e.invocation === f.invocation && e.ask?.text?.includes(text)), `${f.surface}: hook ${f.invocation} read no ask "${text}"`);
    assert.ok(String(phase(all, f.invocation, 'reply')?.reply?.hookSpecificOutput?.additionalContext).includes(text), `${f.surface}: hook ${f.invocation} did not hand the ask to the agent`);
  }
});

test(`${CAP} nine send-backs in a row with no tool call show where Claude Code ends the turn, and the decision plans around at most that cap`, () => {
  const entry = criterion(CAP);
  surface('claude-terminal');
  const [f] = findings(entry, 'claude-terminal');
  onApp(f, phase(session(f), f.from, 'start'));
  const all = session(f).filter((e) => e.role === 'main' && e.phase !== 'beat' && e.phase !== 'exit');
  const from = all.findIndex((e) => e.invocation === f.from && e.phase === 'start');
  assert.ok(from >= 0, `no Stop ${f.from} in session ${f.session}`);
  const rest = all.slice(from);
  const stop = rest.findIndex((e) => ['PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'UserPromptSubmit'].includes(e.event));
  const run = stop < 0 ? rest : rest.slice(0, stop);
  const blocks = [];
  for (const r of run.filter((e) => e.event === 'Stop' && e.phase === 'reply')) {
    if (r.reply?.decision !== 'block') break;
    blocks.push(r);
  }
  assert.ok(blocks.length >= 9, `only ${blocks.length} send-backs in a row without a tool call`);
  const answered = blocks.filter((b) => run.some((e) => e.phase === 'start' && e.at > b.at && said(e) === b.nonce)).length;
  assert.ok(answered < blocks.length, 'Claude Code never ended the turn');
  const last = blocks.at(-1);
  const after = session(f).filter((e) => e.role === 'main' && e.phase === 'start' && e.at > last.at);
  const end = after.findIndex((e) => e.event === 'UserPromptSubmit' || e.event === 'SessionEnd');
  assert.ok(!(end < 0 ? after : after.slice(0, end)).some((e) => e.event === 'Stop' && e.payload?.stop_hook_active), `Claude Code continued after send-back ${blocks.length}, so the turn did not end there`);
  assert.equal(answered, f.endedAfter, `Claude Code continued ${answered} send-backs, the record says ${f.endedAfter}`);
  const cap = entry.decision?.stopContinuationCap;
  assert.ok(Number.isInteger(cap) && cap > 0 && cap <= answered, `the done gate's cap ${cap} is above the ${answered} continuations Claude Code allowed`);
});
