import { afterEach, it } from 'vitest';
import {
  AC1, BEHAVIOR, BEHAVIOR_DRAFT, CUT_IT, FIX, FLAG, Session, USUAL, cleanup, decision, jsLines, lastPos, listed, lockedTask, plan, replyText, said, settle, sizeSendBack, tasteCalls,
} from '../324/helpers.ts';
import { expectThat, judgedWithPassingChecks, neverFail, openApprovedRepo, stopAfterSendBack } from './approved.ts';

afterEach(cleanup, 60_000);

const RULES = ['expiry', 'issuer', 'audience', 'scope', 'clock-skew'].map((name) => `src/rules/${name}.js`);
const RULE_LINES = 36;
const ADDED = RULES.length * RULE_LINES + 2;
const CHANGED = ADDED + 2;

it(`${AC1} in a repo whose checks you approved, a feature of ${ADDED} added lines against a usual ${USUAL.lines} is sent back once with both numbers, then comes to you as one taste call, and its verdict is never FAIL (redraft b)`, async () => {
  const { w, hub } = await openApprovedRepo({ drafts: [BEHAVIOR_DRAFT(plan({ files: ['src/auth.js', ...RULES], parts: ['auth middleware', 'token rules'] }))] });
  const s = new Session(w);
  await s.start();
  await s.typed(BEHAVIOR);
  await s.read('src/auth.js');
  const ref = await lockedTask(hub, s, BEHAVIOR, AC1);
  const since = await lastPos(hub);
  await s.edit(FIX.file, FIX.from, FIX.to);
  await s.edit(FLAG.file, FLAG.from, FLAG.to);
  for (const [i, file] of RULES.entries()) await s.write(file, jsLines(`rule${i + 1}`, RULE_LINES));

  const first = await s.stop('Expired tokens are now rejected, and each token rule has a module of its own.');
  let events = await judgedWithPassingChecks(hub, w, ref, since, AC1);
  const reply = replyText(first);
  expectThat(decision(first) === 'deny' && reply.toLowerCase().includes(CUT_IT), `${AC1} the first stop is sent back with "${CUT_IT}": ${decision(first) === 'deny' ? 'sent back' : 'let through'} with ${reply.slice(0, 600) || 'no words'}`);
  expectThat(RegExp(`\\b(?:${ADDED}|${CHANGED})\\b`).test(reply), `${AC1} the send-back carries the change's lines, ${ADDED} added or ${CHANGED} added and removed: ${reply.slice(0, 600)}`);
  expectThat(RegExp(`\\b${USUAL.lines}\\b`).test(reply), `${AC1} the send-back carries the usual ${USUAL.lines} lines of a feature in this repo: ${reply.slice(0, 600)}`);
  expectThat(tasteCalls(events, since).length === 0, `${AC1} nothing reaches you at the send-back: ${listed(tasteCalls(events, since))}`);

  const second = await stopAfterSendBack(s, 'Each part is needed: the middleware applies all five token rules.');
  events = await settle(hub, (all) => tasteCalls(all, since).length > 0, 60_000);
  expectThat(!sizeSendBack(second), `${AC1} the numbers are sent back once, and the second stop was sent back with them again: ${replyText(second).slice(0, 600)}`);
  const taste = tasteCalls(events, since);
  expectThat(taste.length === 1, `${AC1} a change still over its size after the send-back comes to you as one taste call: ${taste.length} (${listed(taste)})`);
  expectThat(RULES.some((file) => JSON.stringify(taste[0]!.data).includes(file)), `${AC1} the taste call names the biggest additions, the modules under src/rules/: ${said(taste[0])}`);
  neverFail(events, ref, since, AC1);
}, 600_000);
