import { afterAll, describe, expect, it } from 'vitest';
import {
  appliedWithin, begin, cleanup, failsNaming, failureOf, history, holder, linesNaming, namesMachine, party, propose, proposed, quoteWords, ranInSession,
  recordWithin, resultsFor, SURFACE,
  type Fact, type Party, type Ran,
} from './helpers.ts';

afterAll(cleanup);

const FACT: Fact = {
  target: 'slice:shop-stripe',
  line: 'Export STRIPE_API_BASE pointing at stripe-mock for the shop checkout tests',
  quote: 'checkout spec hit api.stripe.com and got 401 Unauthorized: the sandbox credential was rotated on Tuesday',
};

interface Seen { party: Party; handle: string; proposal: string; listed: Ran }
async function scenario(plant?: string): Promise<Seen> {
  const p = await party(plant);
  holder(p.bob);
  const wk = await begin(p.bob);
  const handle = ranInSession(wk, `npm ERR! ${FACT.quote}\n`);
  const proposal = proposed(await propose(wk, FACT, handle), 'bob');
  await recordWithin(p.w, (evs) => resultsFor(evs, handle).length > 0, 60_000);
  await appliedWithin(wk, FACT.line, 30_000);
  return { party: p, handle, proposal, listed: await history(p.carol, plant) };
}

function judge(s: Seen): void {
  const out = s.listed.stdout;
  const said = `it said: ${out.slice(0, 1500)} (exit ${s.listed.code}, stderr ${s.listed.stderr.slice(0, 600)})`;
  expect(linesNaming(out, [FACT.line, FACT.target, s.proposal]).length, `"What did you learn this week?", asked by carol, lists the change ${s.proposal}; ${said}`).toBeGreaterThan(0);
  expect(out.includes(s.handle), `the history lists the change ${s.proposal} with its handle ${s.handle}; ${said}`).toBe(true);
  expect(namesMachine(out, s.party.bob), `the history names the machine the quote of ${s.proposal} was checked on, bob's (${s.party.bob.machineId.slice(0, 8)}); ${said}`).toBe(true);
  const words = quoteWords(FACT, [s.handle]).filter((w) => new RegExp(`\\b${w}\\b`, 'i').test(out));
  expect(words, `the history's listing of the change ${s.proposal} holds no word of its quote; ${said}`).toEqual([]);
}

describe('#3396.3fb7ea69 "What did you learn this week?" asked by the other person', () => {
  it('#3396.3fb7ea69 carol\'s history lists bob\'s change with its handle and the machine its quote was checked on and no word of the quote, and a history that prints the quote fails naming the change', async () => {
    judge(await scenario());
    const planted = await scenario(SURFACE.plants.historyQuotes);
    failsNaming(failureOf(() => judge(planted)), [planted.proposal], 'the planted history that prints the quote');
  }, 600_000);
});
