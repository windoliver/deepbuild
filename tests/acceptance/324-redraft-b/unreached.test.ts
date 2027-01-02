import { afterEach, it } from 'vitest';
import {
  AC4, BEHAVIOR, BEHAVIOR_DRAFT, FIX, FLAG, Session, claimRecord, cleanup, decision, lastPos, listed, lockedTask, plan, replyText, said, settle, tasteCalls, type Ran,
} from '../324/helpers.ts';
import { expectThat, judgedWithPassingChecks, listsApart, openApprovedRepo, stopAfterSendBack } from './approved.ts';

afterEach(cleanup, 60_000);

const PLANNED = 'src/auth.js';
const REACHED = 'src/clock.js';
const UNREACHED = 'src/billing.js';
const TOTAL = 'lines.reduce((a, l) => a + l.amount, 0)';
const ROUNDED = `Math.round(${TOTAL} * 100) / 100`;
const sentBackFor = (ran: Ran, file: string): boolean => decision(ran) === 'deny' && replyText(ran).includes(file);

it(`${AC4} in a repo whose checks you approved, ${UNREACHED}, which neither the plan nor a check reaches, is listed in the claim apart from ${PLANNED} and ${REACHED}, sent back once, then comes to you as one taste call with its diff (redraft b)`, async () => {
  const { w, hub } = await openApprovedRepo({ drafts: [BEHAVIOR_DRAFT(plan({ files: [PLANNED], parts: ['auth middleware'] }))] });
  const s = new Session(w);
  await s.start();
  await s.typed(BEHAVIOR);
  await s.read(PLANNED);
  const ref = await lockedTask(hub, s, BEHAVIOR, AC4);
  const since = await lastPos(hub);
  await s.edit(FIX.file, FIX.from, FIX.to);
  await s.edit(FLAG.file, FLAG.from, FLAG.to);
  await s.read(REACHED);
  await s.edit(REACHED, 'Date.now()', 'new Date().getTime()');
  await s.read(UNREACHED);
  await s.edit(UNREACHED, TOTAL, ROUNDED);

  const first = await s.stop('Expired tokens are now rejected, and invoice totals round to the cent.');
  let events = await judgedWithPassingChecks(hub, w, ref, since, AC4);
  const record = claimRecord(events, ref, since);
  expectThat(listsApart(record.map((e) => e.data), [UNREACHED], [PLANNED, REACHED]).length > 0, `${AC4} the claim lists ${UNREACHED} without ${PLANNED}, which the plan names, and ${REACHED}, which the checks load: ${listed(record)}`);
  expectThat(sentBackFor(first, UNREACHED), `${AC4} the first stop is sent back naming ${UNREACHED}: ${decision(first) === 'deny' ? 'sent back' : 'let through'} with ${replyText(first).slice(0, 600) || 'no words'}`);
  expectThat(!replyText(first).includes(REACHED), `${AC4} the checks load ${REACHED}, so the send-back never names it: ${replyText(first).slice(0, 600)}`);
  expectThat(tasteCalls(events, since).length === 0, `${AC4} nothing reaches you at the send-back: ${listed(tasteCalls(events, since))}`);

  const second = await stopAfterSendBack(s, 'The rounding is needed: a rejected token must not leave a half cent on the invoice.');
  events = await settle(hub, (all) => tasteCalls(all, since).length > 0, 60_000);
  expectThat(!sentBackFor(second, UNREACHED), `${AC4} ${UNREACHED} is sent back once, and the second stop was sent back for it again: ${replyText(second).slice(0, 600)}`);
  const taste = tasteCalls(events, since);
  expectThat(taste.length === 1, `${AC4} a file still changed after the send-back comes to you as one taste call: ${taste.length} (${listed(taste)})`);
  const shown = JSON.stringify(taste[0]!.data);
  expectThat(shown.includes(UNREACHED) && shown.includes(ROUNDED), `${AC4} the taste call names ${UNREACHED} and carries its diff, with the line it gained: ${said(taste[0])}`);
}, 600_000);
