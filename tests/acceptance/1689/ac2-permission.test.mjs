import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, COMMAND, EMPTY, FAKES, said, savedDecision, startHub, stdoutOf, untilPrompt } from './helpers.mjs';

const ALLOW = { hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: { behavior: 'allow' } } };

test(`${AC2} AC2: a fake adapter with Claude Code's facts and caps (answerPermission true) has its PermissionRequest held and answered from a saved decision with the reply its own permissionReply part writes`, async (t) => {
  const hub = await startHub(t);
  await savedDecision(hub);
  const claude = await untilPrompt(hub, 'claude-code', 'bbbbbbbb-1689-4000-8000-000000000002');
  t.diagnostic(`claude-code: ${said(claude)}`);
  assert.equal(typeof claude.ack?.hold_until_ms, 'number', `Claude Code's prompt for \`${COMMAND}\` was not held for its ask: ${said(claude)}`);
  assert.deepEqual(stdoutOf(claude.reply), ALLOW, `Claude Code's prompt for \`${COMMAND}\`, which the saved decision covers, was not answered allow: ${said(claude)}`);
  const fake = await untilPrompt(hub, FAKES.answers, 'cccccccc-1689-4000-8000-000000000003');
  t.diagnostic(`${FAKES.answers}: ${said(fake)}`);
  assert.equal(fake.ack?.error, undefined, `the hub refused the hook of the fake adapter ${FAKES.answers}, registered through DEEP_HUB_TEST_FACTS: ${said(fake)}`);
  assert.equal(typeof fake.ack?.hold_until_ms, 'number', `the fake adapter ${FAKES.answers}, which declares answerPermission, had its prompt for \`${COMMAND}\` let go unheld, unlike Claude Code's: ${said(fake)}`);
  assert.deepEqual(stdoutOf(fake.reply), { ...ALLOW, answeredBy: FAKES.answers, decision: 'allow' }, `the fake adapter ${FAKES.answers}'s prompt for \`${COMMAND}\`, which the saved decision covers, was not answered allow by its own permissionReply part: ${said(fake)}`);
  assert.equal(fake.reply.exit, 0, `the fake adapter's reply does not exit 0: ${said(fake)}`);
});

test(`${AC2} AC2: a fake adapter with Claude Code's facts but answerPermission false has its PermissionRequest neither held nor answered, as pi's is, though a saved decision covers it`, async (t) => {
  const hub = await startHub(t);
  await savedDecision(hub);
  const claude = await untilPrompt(hub, 'claude-code', 'dddddddd-1689-4000-8000-000000000004');
  t.diagnostic(`claude-code: ${said(claude)}`);
  assert.deepEqual(stdoutOf(claude.reply), ALLOW, `Claude Code's prompt for \`${COMMAND}\`, which the saved decision covers, was not answered allow: ${said(claude)}`);
  const pi = await untilPrompt(hub, 'pi', 'eeeeeeee-1689-4000-8000-000000000005');
  t.diagnostic(`pi: ${said(pi)}`);
  assert.equal(pi.ack?.hold_until_ms, null, `pi's PermissionRequest was held: ${said(pi)}`);
  assert.deepEqual(pi.reply, EMPTY, `pi's PermissionRequest was answered: ${said(pi)}`);
  const fake = await untilPrompt(hub, FAKES.quiet, 'ffffffff-1689-4000-8000-000000000006');
  t.diagnostic(`${FAKES.quiet}: ${said(fake)}`);
  assert.equal(fake.ack?.error, undefined, `the hub refused the hook of the fake adapter ${FAKES.quiet}, registered through DEEP_HUB_TEST_FACTS: ${said(fake)}`);
  assert.equal(fake.ack?.hold_until_ms, null, `the fake adapter ${FAKES.quiet}, which declares answerPermission false, had its prompt for \`${COMMAND}\` held, unlike pi's: ${said(fake)}`);
  assert.deepEqual(fake.reply, EMPTY, `the fake adapter ${FAKES.quiet}, which declares answerPermission false, had its prompt for \`${COMMAND}\` answered, unlike pi's: ${said(fake)}`);
});
