import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, FAKES, rowFor, said, startHub, startSession, status, unread } from './helpers.mjs';

const sid = (n) => `0f1689d5-0000-4000-8000-${String(n).padStart(12, '0')}`;

test(`${AC2} AC2: in a repo whose own status line shadows the forwarder, a fake's plan windows read unknown exactly when its facts read usage from the status line, as Claude Code's do and Codex's and Cursor's don't`, { timeout: 600_000 }, async (t) => {
  const hub = await startHub(t);
  const sessions = [
    ['claude-code', sid(1), 'claude', {}],
    ['cursor', sid(2), 'claude', { cursor_version: '2026.11.20' }],
    ['codex', sid(3), 'codex', {}],
    [FAKES.claudeCopy.name, sid(4), 'claude', {}],
    [FAKES.claudeNoStatusLine.name, sid(5), 'claude', {}],
    [FAKES.codexCopy.name, sid(6), 'codex', {}],
    [FAKES.codexStatusLine.name, sid(7), 'codex', {}],
  ];
  for (const [agent, id, shape, extra] of sessions) {
    const { started } = await startSession(hub, agent, id, { shape, extra });
    assert.ok(started.ack?.ack && !started.ack.error, `${agent}'s SessionStart is acknowledged: ${JSON.stringify(started.ack)}`);
  }
  const read = await status(hub);
  for (const [agent] of sessions) assert.ok(rowFor(read, agent), `deep status lists ${agent}'s session: ${said(read, agent)}\n${read.stdout}`);
  assert.ok(unread(rowFor(read, 'claude-code')), `Claude Code's row reads its windows unknown, naming the file: ${said(read, 'claude-code')}`);
  for (const agent of ['cursor', 'codex', FAKES.claudeNoStatusLine.name, FAKES.codexCopy.name]) assert.ok(!unread(rowFor(read, agent)), `${agent}'s row reads no unknown window: ${said(read, agent)}`);
  assert.ok(unread(rowFor(read, FAKES.claudeCopy.name)), `${FAKES.claudeCopy.name} (Claude Code's facts) reads its windows unknown: ${said(read, FAKES.claudeCopy.name)}`);
  assert.ok(unread(rowFor(read, FAKES.codexStatusLine.name)), `${FAKES.codexStatusLine.name} (Codex's facts, usage from the status line) reads its windows unknown: ${said(read, FAKES.codexStatusLine.name)}`);
});
