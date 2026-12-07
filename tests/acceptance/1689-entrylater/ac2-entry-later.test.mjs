import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, FAKE, claudeShaped, promptedBeforeItsEntry, shown, startHub } from './helpers.mjs';

test(`${AC2} AC2: a fake adapter with Claude Code's facts and parts, whose prompt hook comes before its transcript entry, has the prompt's origin read from that entry once written (person), as Claude Code's is`, async (t) => {
  const hub = await startHub(t);
  const claude = await promptedBeforeItsEntry(hub, claudeShaped(t, hub, 'claude-code'), 'Make the header match the brand.');
  t.diagnostic(`claude-code: ${shown(hub, claude)}`);
  assert.equal(claude.refused, undefined, `the hub refused Claude Code's SessionStart: ${shown(hub, claude.refused)}`);
  assert.ok(claude.ask, `Claude Code's prompt was not recorded as a user.ask within 20 s: ${shown(hub, claude.reply)}`);
  assert.equal(claude.ask.data?.from, 'person', `Claude Code's prompt, whose transcript entry (turnOrigin human) was written after its hook, was not recorded as the person's: ${shown(hub, claude.ask)}`);
  const fake = await promptedBeforeItsEntry(hub, claudeShaped(t, hub, FAKE), 'Make the footer match the brand.');
  t.diagnostic(`${FAKE}: ${shown(hub, fake)}`);
  assert.equal(fake.refused, undefined, `the hub refused the SessionStart of the fake adapter ${FAKE}, registered through DEEP_HUB_TEST_FACTS: ${shown(hub, fake.refused)}`);
  assert.ok(fake.ask, `the fake adapter ${FAKE}'s prompt was not recorded as a user.ask within 20 s: ${shown(hub, fake.reply)}`);
  assert.equal(fake.ask.data?.from, 'person', `the fake adapter ${FAKE}, whose facts read a prompt's origin by joining its prompt_id to the transcript entry's promptId, had its prompt recorded without waiting for that entry, unlike Claude Code's: ${shown(hub, fake.ask)}`);
});
