import { afterAll, describe, expect, it } from 'vitest';
import {
  appliedWithin, begin, changesCiting, cleanup, failsNaming, failureOf, filesHolding, holder, party, propose, proposed, ranInSession, recordWithin, resultsFor, resultThere, SURFACE,
  type Ev, type Fact, type Party,
} from './helpers.ts';

afterAll(cleanup);

const FACT: Fact = {
  target: 'slice:shop-db',
  line: 'Point the shop tests at PGPORT 6543',
  quote: 'ECONNREFUSED 127.0.0.1:5432 while seeding fixtures; the integration database listens on 6543',
};

interface Seen { party: Party; handle: string; proposal: string; events: Ev[]; applied: boolean; holding: string[] }
async function scenario(plant?: string): Promise<Seen> {
  const p = await party(plant);
  holder(p.bob);
  const wk = await begin(p.bob);
  const handle = ranInSession(wk, `npm ERR! ${FACT.quote}\n`);
  const proposal = proposed(await propose(wk, FACT, handle), 'bob');
  const events = await recordWithin(p.w, (evs) => resultsFor(evs, handle).length > 0, 60_000);
  const applied = await appliedWithin(wk, FACT.line, 30_000);
  return { party: p, handle, proposal, events, applied, holding: filesHolding(p.w.hub.root, FACT.quote) };
}

function judge(s: Seen): void {
  const bob = s.party.bob;
  expect(changesCiting(s.events, s.handle).length, `the project's record holds the change ${s.proposal} with the handle ${s.handle}`).toBeGreaterThan(0);
  const results = resultsFor(s.events, s.handle);
  expect(results.some((r) => r.outcome === 'found' && resultThere(r, bob)), `the record holds a result for ${s.handle} saying the quote was found on bob's machine (${bob.machineId.slice(0, 8)}): ${JSON.stringify(results.map((r) => r.event)).slice(0, 2000)}`).toBe(true);
  expect(s.applied, `the change ${s.proposal} applies to bob's session: a start of it carries "${FACT.line}"`).toBe(true);
  expect(s.holding, `no file under the hub's state folder holds the quote's text, yet these do: ${s.holding.join(', ')}`).toEqual([]);
}

describe('#3396.b6639df3 a quote found on the machine that holds the transcript', () => {
  it('#3396.b6639df3 the record keeps the handle and a found result from bob\'s machine, the change applies to his session, the hub\'s state folder holds no quote, and a hub that stores it fails naming the file', async () => {
    judge(await scenario());
    const planted = await scenario(SURFACE.plants.keepsQuote);
    expect(planted.holding.length, 'the planted hub that stores the quote leaves it in a file under its state folder').toBeGreaterThan(0);
    failsNaming(failureOf(() => judge(planted)), planted.holding, 'the planted hub that stores the quote');
  }, 600_000);
});
