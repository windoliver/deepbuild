import { afterAll, describe, expect, it } from 'vitest';
import {
  appliedWithin, begin, changesCiting, cleanup, failsNaming, failureOf, history, party, propose, proposed, ranInSession, record, recordWithin, restart,
  shareWithHub, SURFACE, startSliceOf,
  type Ev, type Fact, type Ran,
} from './helpers.ts';

afterAll(cleanup);

const FACT: Fact = {
  target: 'slice:shop-tz',
  line: 'Set TZ to UTC for the shop date tests',
  quote: 'expected 2026-03-29T01:00:00Z but the invoice printed 03:00 local summer time',
};

interface Seen { handle: string; proposal: string; linked: boolean; applied: boolean; events: Ev[]; listed: Ran }
async function scenario(plant?: string): Promise<Seen> {
  const p = await party(plant);
  const wk = await begin(p.bob);
  const handle = ranInSession(wk, `npm ERR! ${FACT.quote}\n`);
  shareWithHub(p.w, wk);
  await restart(p.w);
  const session = wk.session.id.replace(/-/g, '');
  const archived = await recordWithin(p.w, (evs) => evs.some((e) => e.kind === 'transcript.archived' && String(e.data?.session ?? '').replace(/-/g, '').endsWith(session)), 60_000);
  const linked = archived.some((e) => e.kind === 'transcript.archived' && String(e.data?.session ?? '').replace(/-/g, '').endsWith(session));
  expect(linked, `the record links bob's session ${session} to an archived transcript once a copy of it is on the hub's machine and the hub's transcript archive has made its pass`).toBe(true);
  await startSliceOf(wk);
  const proposal = proposed(await propose(wk, FACT, handle), 'bob');
  const applied = await appliedWithin(wk, FACT.line, 60_000);
  return { handle, proposal, linked, applied, events: await record(p.w), listed: await history(p.carol, plant) };
}

function judge(s: Seen): void {
  expect(s.applied, `the change ${s.proposal} from a session whose transcript the record links applies at once, with no machine running a holder: the hub reads ${s.handle} in the archived transcript itself`).toBe(true);
  const kept = changesCiting(s.events, s.handle).some((e) => (e.data.evidence as { at: string; quote: string }[]).some((q) => q.at === s.handle && q.quote === FACT.quote));
  expect(kept, `the record keeps the quote of the change ${s.proposal} beside ${s.handle}, as on a hub with one person`).toBe(true);
  expect(s.listed.stdout.includes(FACT.quote), `"What did you learn this week?" lists the change ${s.proposal} with its quote; it said: ${s.listed.stdout.slice(0, 1500)} (stderr ${s.listed.stderr.slice(0, 600)})`).toBe(true);
}

describe('#3396.404547b0 a change from a session whose transcript is shared with the project', () => {
  it('#3396.404547b0 the hub reads the quote at append from the linked transcript with no other machine asked, the history lists it with its quote, and a hub that drops it fails naming the change', async () => {
    judge(await scenario());
    const planted = await scenario(SURFACE.plants.dropsShared);
    failsNaming(failureOf(() => judge(planted)), [planted.proposal], 'the planted hub that drops a shared session\'s quote');
  }, 600_000);
});
