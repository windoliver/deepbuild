import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, anyWords, COMMAND, contextOf, ENTRY, FAKES, said, startHub, untilCall, warned, WORDS } from './helpers.mjs';

const told = (who, called) => `${who}'s PreToolUse for \`${COMMAND}\`, which the warn entry ${ENTRY} met, was not told \`${WORDS}\` in its reply's additionalContext: ${said(called)}`;
const notTold = (who, called, as) => `${who}'s PreToolUse for \`${COMMAND}\` was given the warn entry ${ENTRY}'s words in its hook reply, unlike ${as}'s: ${said(called)}`;

test(`${AC2} AC2: a fake adapter with Claude Code's facts and parts gets a warn entry's words as context in its PreToolUse reply, as Claude Code does, and one with the same facts and caps but no contextReply part does not, as Cursor does not`, async (t) => {
  const hub = await startHub(t);
  const claude = await untilCall(hub, 'claude-code', 'aaaaaaaa-1689-4c00-8000-000000000001');
  t.diagnostic(`claude-code: ${said(claude)}`);
  assert.ok(warned(claude), told('Claude Code', claude));
  assert.equal(contextOf(claude.reply)?.hookEventName, 'PreToolUse', `Claude Code's warn words are not PreToolUse output: ${said(claude)}`);
  const cursor = await untilCall(hub, 'cursor', 'bbbbbbbb-1689-4c00-8000-000000000002', { extra: { cursor_version: '2026.11.1' } });
  t.diagnostic(`cursor: ${said(cursor)}`);
  assert.equal(cursor.ack?.error, undefined, `the hub refused Cursor's hook: ${said(cursor)}`);
  assert.equal(anyWords(cursor), false, notTold('Cursor', cursor, 'the base'));
  const fake = await untilCall(hub, FAKES.claudeCopy.name, 'cccccccc-1689-4c00-8000-000000000003');
  t.diagnostic(`${FAKES.claudeCopy.name}: ${said(fake)}`);
  assert.equal(fake.ack?.error, undefined, `the hub refused the hook of the fake adapter ${FAKES.claudeCopy.name}, registered through DEEP_HUB_TEST_FACTS: ${said(fake)}`);
  assert.ok(warned(fake), told(`the fake adapter ${FAKES.claudeCopy.name}, with Claude Code's facts and parts (contextReply among them),`, fake));
  assert.equal(contextOf(fake.reply)?.hookEventName, 'PreToolUse', `the fake adapter ${FAKES.claudeCopy.name}'s warn words are not PreToolUse output: ${said(fake)}`);
  assert.equal(fake.reply.exit, 0, `the fake adapter ${FAKES.claudeCopy.name}'s reply does not exit 0: ${said(fake)}`);
  const bare = await untilCall(hub, FAKES.claudeBare.name, 'dddddddd-1689-4c00-8000-000000000004');
  t.diagnostic(`${FAKES.claudeBare.name}: ${said(bare)}`);
  assert.equal(bare.ack?.error, undefined, `the hub refused the hook of the fake adapter ${FAKES.claudeBare.name}, registered through DEEP_HUB_TEST_FACTS: ${said(bare)}`);
  assert.equal(anyWords(bare), false, notTold(`the fake adapter ${FAKES.claudeBare.name}, with Claude Code's facts and caps but no contextReply part,`, bare, 'any adapter with no contextReply part'));
  assert.equal(bare.reply?.exit, 0, `the fake adapter ${FAKES.claudeBare.name}'s call, which only a warn entry met, was not let through: ${said(bare)}`);
});

test(`${AC2} AC2: a fake adapter with Codex's facts and parts gets no words in its PreToolUse reply from a warn entry, as Codex gets none, and one with Codex's facts and caps plus a contextReply part gets them`, async (t) => {
  const hub = await startHub(t);
  const codex = await untilCall(hub, 'codex', 'eeeeeeee-1689-4c00-8000-000000000005', { shape: 'codex' });
  t.diagnostic(`codex: ${said(codex)}`);
  assert.equal(codex.ack?.error, undefined, `the hub refused Codex's hook: ${said(codex)}`);
  assert.equal(anyWords(codex), false, notTold('Codex', codex, 'the base'));
  assert.equal(codex.reply?.exit, 0, `Codex's call, which only a warn entry met, was not let through: ${said(codex)}`);
  const copy = await untilCall(hub, FAKES.codexCopy.name, 'ffffffff-1689-4c00-8000-000000000006', { shape: 'codex' });
  t.diagnostic(`${FAKES.codexCopy.name}: ${said(copy)}`);
  assert.equal(copy.ack?.error, undefined, `the hub refused the hook of the fake adapter ${FAKES.codexCopy.name}, registered through DEEP_HUB_TEST_FACTS: ${said(copy)}`);
  assert.equal(anyWords(copy), false, notTold(`the fake adapter ${FAKES.codexCopy.name}, with Codex's facts and parts,`, copy, 'Codex'));
  assert.equal(copy.reply?.exit, 0, `the fake adapter ${FAKES.codexCopy.name}'s call, which only a warn entry met, was not let through: ${said(copy)}`);
  const fake = await untilCall(hub, FAKES.codexContext.name, 'abababab-1689-4c00-8000-000000000007', { shape: 'codex' });
  t.diagnostic(`${FAKES.codexContext.name}: ${said(fake)}`);
  assert.equal(fake.ack?.error, undefined, `the hub refused the hook of the fake adapter ${FAKES.codexContext.name}, registered through DEEP_HUB_TEST_FACTS: ${said(fake)}`);
  assert.ok(warned(fake), told(`the fake adapter ${FAKES.codexContext.name}, with Codex's facts and caps and a contextReply part,`, fake));
  assert.equal(contextOf(fake.reply)?.hookEventName, 'PreToolUse', `the fake adapter ${FAKES.codexContext.name}'s warn words are not PreToolUse output: ${said(fake)}`);
  assert.equal(fake.reply.exit, 0, `the fake adapter ${FAKES.codexContext.name}'s reply does not exit 0: ${said(fake)}`);
});
