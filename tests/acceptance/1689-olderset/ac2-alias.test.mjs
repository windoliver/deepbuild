import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, allEvents, claudeShaped, olderSetOf, olderSetReading, plainText, shown, started, startHub, syncLanded } from './helpers.mjs';

test(`${AC2} AC2: a sync that reached claude-code reaches a session recorded under its alias claude, which maps to the same adapter, and not a Cursor session, whose hooks Claude Code's facts read`, async (t) => {
  const hub = await startHub(t);
  const cursor = await started(t, hub, claudeShaped(hub, 'cursor'));
  assert.equal(cursor.refused, undefined, `the hub refused Cursor's SessionStart: ${shown(hub, cursor.refused)}`);
  const alias = await started(t, hub, claudeShaped(hub, 'claude'));
  assert.equal(alias.refused, undefined, `the hub refused the SessionStart of agent claude: ${shown(hub, alias.refused)}`);
  const sync = await syncLanded(hub, ['claude-code']);
  const aliasReading = await olderSetReading(hub, alias.s, 30_000);
  const record = await allEvents(hub);
  t.diagnostic(`claude: ${shown(hub, olderSetOf(record, alias.s))}; cursor: ${shown(hub, olderSetOf(record, cursor.s))}`);
  assert.equal(aliasReading, plainText(sync), `the session of agent claude, which maps to Claude Code's adapter, was not counted as reached by ${sync}, which reached claude-code: ${shown(hub, aliasReading)}`);
  assert.deepEqual(olderSetOf(record, cursor.s), [], `Cursor's session was counted as reached by ${sync}, which named only claude-code: ${shown(hub, olderSetOf(record, cursor.s))}`);
});
