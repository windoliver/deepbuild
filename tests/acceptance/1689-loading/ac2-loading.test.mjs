import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, anyRule, FAKES, noticed, readInScope, RULE, RULE_FILE, said, started, startHub, startsOf, TOUCHED } from './helpers.mjs';

const heard = (who, called) => `${who}'s Read of ${TOUCHED}, the first call inside the scope of ${RULE_FILE}, was not told "${RULE}" in its reply's additionalContext: ${said(called)}`;
const notHeard = (who, called, as) => `${who}'s Read of ${TOUCHED} was told the scoped rule "${RULE}", unlike ${as}: ${said(called)}`;
const accepted = (who, called) => `the hub refused ${who}'s hook: ${said(called)}`;

test(`${AC2} AC2: a fake adapter with Codex's facts and parts hears a scoped rule at its first call inside the rule's scope, as Codex and Claude Code do, and one with pi's facts and parts hears none, as pi and Cursor hear none`, async (t) => {
  const hub = await startHub(t);
  const claude = await readInScope(hub, 'claude-code', 'aaaaaaaa-1689-4d00-8000-000000000001');
  t.diagnostic(`claude-code: ${said(claude)}`);
  assert.ok(noticed(claude), heard('Claude Code', claude));
  const codex = await readInScope(hub, 'codex', 'bbbbbbbb-1689-4d00-8000-000000000002', { shape: 'codex' });
  t.diagnostic(`codex: ${said(codex)}`);
  assert.ok(noticed(codex), heard('Codex', codex));
  const fake = await readInScope(hub, FAKES.codexCopy.name, 'cccccccc-1689-4d00-8000-000000000003', { shape: 'codex' });
  t.diagnostic(`${FAKES.codexCopy.name}: ${said(fake)}`);
  assert.equal(fake.ack?.error, undefined, accepted(`the fake adapter ${FAKES.codexCopy.name}, registered through DEEP_HUB_TEST_FACTS,`, fake));
  assert.ok(noticed(fake), heard(`the fake adapter ${FAKES.codexCopy.name}, with Codex's facts (ruleLoad among them) and parts,`, fake));
  const cursor = await readInScope(hub, 'cursor', 'dddddddd-1689-4d00-8000-000000000004', { extra: { cursor_version: '2026.11.1' } });
  t.diagnostic(`cursor: ${said(cursor)}`);
  assert.equal(cursor.ack?.error, undefined, accepted('Cursor', cursor));
  assert.equal(anyRule(cursor), false, notHeard('Cursor', cursor, 'the base'));
  const pi = await readInScope(hub, 'pi', 'eeeeeeee-1689-4d00-8000-000000000005', { shape: 'pi' });
  t.diagnostic(`pi: ${said(pi)}`);
  assert.equal(anyRule(pi), false, notHeard('pi', pi, 'the base'));
  const bare = await readInScope(hub, FAKES.piCopy.name, 'ffffffff-1689-4d00-8000-000000000006', { shape: 'pi' });
  t.diagnostic(`${FAKES.piCopy.name}: ${said(bare)}`);
  assert.equal(bare.ack?.error, undefined, accepted(`the fake adapter ${FAKES.piCopy.name}, registered through DEEP_HUB_TEST_FACTS,`, bare));
  assert.equal(anyRule(bare), false, notHeard(`the fake adapter ${FAKES.piCopy.name}, with pi's facts (no ruleLoad) and parts,`, bare, 'pi'));
});

test(`${AC2} AC2: a fake adapter with Claude Code's facts and parts has the deepbuild server's tool load counted at its session's start, as Claude Code does, and one whose toolLoading reads no way, Codex and Cursor have none counted`, async (t) => {
  const hub = await startHub(t);
  const ids = {
    claude: 'abababab-1689-4d00-8000-000000000011',
    codex: 'acacacac-1689-4d00-8000-000000000012',
    cursor: 'adadadad-1689-4d00-8000-000000000013',
    fake: 'aeaeaeae-1689-4d00-8000-000000000014',
    unread: 'afafafaf-1689-4d00-8000-000000000015',
  };
  const acks = {
    claude: await started(hub, 'claude-code', ids.claude),
    codex: await started(hub, 'codex', ids.codex, { shape: 'codex' }),
    cursor: await started(hub, 'cursor', ids.cursor, { extra: { cursor_version: '2026.11.1' } }),
    fake: await started(hub, FAKES.claudeCopy.name, ids.fake),
    unread: await started(hub, FAKES.claudeUnread.name, ids.unread),
  };
  for (const [who, called] of Object.entries(acks)) assert.equal(called.ack?.error, undefined, accepted(who, called));
  const starts = await startsOf(hub, Object.values(ids));
  const loadOf = (who) => starts.get(ids[who])?.data?.toolLoad;
  const shown = (who) => JSON.stringify(starts.get(ids[who]) ?? null).slice(0, 3000);
  for (const who of Object.keys(ids)) {
    t.diagnostic(`${who}: ${shown(who)}`);
    assert.ok(starts.get(ids[who]), `no session.start was recorded for ${who}'s session ${ids[who]} within 60 s`);
  }
  const claude = loadOf('claude');
  assert.equal(claude?.way, 'search', `Claude Code's session start, whose ~/.claude.json loads the deepbuild server, does not count its tool load by search: ${shown('claude')}`);
  assert.equal(loadOf('codex'), undefined, `Codex's session start, whose facts read no way its client loads MCP tools, counted a tool load: ${shown('codex')}`);
  assert.equal(loadOf('cursor'), undefined, `Cursor's session start counted a tool load, unlike the base: ${shown('cursor')}`);
  assert.deepEqual(loadOf('fake'), claude, `the fake adapter ${FAKES.claudeCopy.name}, with Claude Code's facts (toolLoading among them) and parts, does not have the deepbuild server's tool load counted as Claude Code's is: ${shown('fake')}`);
  assert.equal(loadOf('unread'), undefined, `the fake adapter ${FAKES.claudeUnread.name}, with Claude Code's facts and parts but a toolLoading that reads no way, counted a tool load: ${shown('unread')}`);
});
