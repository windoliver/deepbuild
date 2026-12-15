import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, allEvents, claudeShaped, codexShaped, daemonText, olderSetOf, olderSetReading, plainText, shown, started, startHub, syncLanded, withDaemonOnClaudeCodeOnly } from './helpers.mjs';

test(`${AC2} AC2: a session started before a sync reads the older set by its adapter's daemon fact: Claude Code given Codex's daemon fact names its daemon by PID, Codex without it reads the plain text`, async (t) => {
  const hub = await startHub(t, withDaemonOnClaudeCodeOnly());
  const claude = await started(t, hub, claudeShaped(hub, 'claude-code'));
  assert.equal(claude.refused, undefined, `the hub refused Claude Code's SessionStart under facts declaring Codex's daemon: ${shown(hub, claude.refused)}`);
  const codex = await started(t, hub, codexShaped(hub));
  assert.equal(codex.refused, undefined, `the hub refused Codex's SessionStart under facts without a daemon: ${shown(hub, codex.refused)}`);
  const sync = await syncLanded(hub, ['claude-code', 'codex']);
  const claudeReading = await olderSetReading(hub, claude.s, 30_000);
  const codexReading = await olderSetReading(hub, codex.s, 30_000);
  const record = await allEvents(hub);
  t.diagnostic(`claude-code: ${shown(hub, olderSetOf(record, claude.s))}; codex: ${shown(hub, olderSetOf(record, codex.s))}`);
  assert.match(String(claudeReading), daemonText('Claude Code', sync), `Claude Code's session, whose facts declare a daemon shared by sessions, did not name Claude Code's daemon by its PID after ${sync} landed: ${shown(hub, claudeReading)}`);
  assert.equal(codexReading, plainText(sync), `Codex's session, whose facts declare no daemon, did not read the plain older-set text after ${sync} landed: ${shown(hub, codexReading)}`);
});
