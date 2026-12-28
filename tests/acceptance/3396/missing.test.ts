import { afterAll, describe, expect, it } from 'vitest';
import {
  appliedWithin, begin, cleanup, failsNaming, failureOf, holder, party, propose, proposed, ranInSession, recordWithin, refusalsNaming, resultsFor, SURFACE,
  type Ev, type Fact,
} from './helpers.ts';

afterAll(cleanup);

const FACT: Fact = {
  target: 'slice:shop-cache',
  line: 'Start redis on port 6380 before the shop tests',
  quote: 'the cache suite expects redis listening on 6380 and fails with ETIMEDOUT otherwise',
};

interface Seen { handle: string; proposal: string; events: Ev[]; applied: boolean }
async function scenario(holderPlant?: string): Promise<Seen> {
  const p = await party();
  holder(p.bob, holderPlant);
  const wk = await begin(p.bob);
  const handle = ranInSession(wk, 'npm ERR! the cache suite failed: Error: connect ECONNREFUSED 127.0.0.1:6379\n');
  const proposal = proposed(await propose(wk, FACT, handle), 'bob');
  const events = await recordWithin(p.w, (evs) => refusalsNaming(evs, handle).length > 0 || resultsFor(evs, handle).length > 0, 60_000);
  const applied = await appliedWithin(wk, FACT.line, 15_000);
  return { handle, proposal, events, applied };
}

function judge(s: Seen): void {
  expect(s.applied, `the change ${s.proposal}, whose quote isn't at ${s.handle} in bob's transcript, never applies to his session`).toBe(false);
  const refusals = refusalsNaming(s.events, s.handle);
  expect(refusals.length, `the record refuses the change ${s.proposal}, naming the handle ${s.handle}; results it holds: ${JSON.stringify(resultsFor(s.events, s.handle).map((r) => r.event)).slice(0, 1500)}`).toBeGreaterThan(0);
}

describe('#3396.a9f21613 a quote that isn\'t at its handle on the holding machine', () => {
  it('#3396.a9f21613 the change is refused naming the handle and never applies, and a holder that reports every quote found applies it and fails naming the change', async () => {
    judge(await scenario());
    const planted = await scenario(SURFACE.plants.holderFindsAll);
    failsNaming(failureOf(() => judge(planted)), [planted.proposal], 'the planted holder that reports every quote as found');
  }, 600_000);
});
