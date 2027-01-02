import { afterEach, describe, it } from 'vitest';
import {
  AC4, BEHAVIOR, BEHAVIOR_DRAFT, CHECK_FILE, FIX, FLAG, Session, claimsOf, cleanup, decision, lastPos, listed, lockedTask, must, plan, replyText, said, settle, type Ran,
} from '../324/helpers.ts';
import { claimLists, expectThat, openApprovedRepo, passedRuns, tasteCallsAfterStop, tasteCallsOnceOne } from './world.ts';

afterEach(cleanup, 60_000);

const PLANNED = 'src/auth.js';
const REACHED = 'src/clock.js';
const UNREACHED = 'src/billing.js';
const ADDED_LINE = '// ROUNDING: invoice totals round half up to the cent.';
const PLAN = plan({ files: [PLANNED], parts: ['auth middleware'] });
const sentBackNaming = (r: Ran, file: string): boolean => decision(r) === 'deny' && replyText(r).includes(file);
const names = (list: string[], file: string): boolean => list.some((entry) => entry.includes(file));

describe(`${AC4} files changed that neither the plan nor any requirement's check reaches are listed, sent back once, then are one taste call with the diff`, () => {
  it(`${AC4} ${UNREACHED} is listed apart from ${PLANNED}, which the plan names, and ${REACHED}, which the checks load; it is sent back once, then is one taste call with the line it gained (redraft a)`, async () => {
    const { w, hub } = await openApprovedRepo({ drafts: [BEHAVIOR_DRAFT(PLAN)] });
    const s = new Session(w);
    await s.start();
    await s.typed(BEHAVIOR);
    await s.read(PLANNED);
    const ref = await lockedTask(hub, s, BEHAVIOR, AC4);
    const since = await lastPos(hub);
    await s.edit(FIX.file, FIX.from, FIX.to);
    await s.edit(FLAG.file, FLAG.from, FLAG.to);
    await s.edit(REACHED, "// The middleware's clock.", "// The middleware's clock, in milliseconds.");
    await s.edit(UNREACHED, '// Billing: invoice totals.', `// Billing: invoice totals.\n${ADDED_LINE}`);

    const first = await s.stop('Expired tokens are now rejected, and billing says how it rounds.');
    const claimed = await settle(hub, (all) => claimsOf(all, ref, since).length > 0);
    must(claimsOf(claimed, ref, since).length > 0, `BLOCKED: ${AC4} the first stop must make a claim for ${ref}`);
    const runs = await passedRuns(hub, ref, since, ['unit', CHECK_FILE], AC4);
    must(runs.every((run) => run.ts <= first.ended), `BLOCKED: ${AC4} what the checks reach is known only once they ran, and a run ended after the first stop's reply: ${listed(runs)}`);
    const { accepted, record } = await claimLists(hub, ref, since, (list) => names(list, UNREACHED) && !names(list, PLANNED) && !names(list, REACHED));
    expectThat(accepted.length > 0, `${AC4} the claim lists ${UNREACHED}, with neither ${PLANNED} nor ${REACHED} beside it: ${listed(record)}`);
    expectThat(sentBackNaming(first, UNREACHED), `${AC4} the first stop is sent back naming ${UNREACHED}: ${decision(first)}, ${replyText(first).slice(0, 600) || 'no words'}`);
    expectThat(!replyText(first).includes(REACHED), `${AC4} the checks reach ${REACHED}, so the send-back never names it: ${replyText(first).slice(0, 600)}`);

    await s.read(UNREACHED);
    const second = await s.stop('The note is needed: the middleware quotes an invoice total in its log line.');
    expectThat(!sentBackNaming(second, UNREACHED), `${AC4} ${UNREACHED} is sent back once, and the second stop was sent back for it again: ${replyText(second).slice(0, 600)}`);
    const raised = await tasteCallsOnceOne(hub, since);
    expectThat(raised.length === 1, `${AC4} still changed after the send-back, it comes to you as one taste call: ${listed(raised)}`);
    const shownToYou = JSON.stringify(raised[0]!.data);
    expectThat(shownToYou.includes(UNREACHED) && shownToYou.includes(ADDED_LINE), `${AC4} the taste call names ${UNREACHED} with its diff, the line "${ADDED_LINE}": ${said(raised[0])}`);

    const before = await lastPos(hub);
    await s.edit(PLANNED, '  now: clock.now,', '  now: () => clock.now(),');
    const third = await s.stop('The middleware reads its clock at each call now.');
    expectThat(!sentBackNaming(third, UNREACHED), `${AC4} ${UNREACHED} is sent back once, and the third stop was sent back for it again: ${replyText(third).slice(0, 600)}`);
    const counted = await tasteCallsAfterStop(hub, s, since, before, AC4);
    expectThat(counted.length === 1, `${AC4} the same question never comes to you twice: ${listed(counted)}`);
  }, 600_000);
});
