import { afterAll, describe, expect, it } from 'vitest';
import {
  appliedWithin, begin, cleanup, failsNaming, failureOf, holder, party, propose, proposed, quietFor, ranInSession, recordWithin, refusalsNaming, resultsFor,
  resultThere, SURFACE, startSliceOf,
  type Ev, type Fact, type Party,
} from './helpers.ts';

afterAll(cleanup);

const THERE: Fact = {
  target: 'slice:shop-node',
  line: 'Use Node 24 for the shop build',
  quote: 'engine mismatch: the shop package requires node >=24 and this shell runs 22.11',
};
const NOT_THERE: Fact = {
  target: 'slice:shop-lint',
  line: 'Run eslint with the flat config in the shop',
  quote: 'eslint found no flat configuration and fell back to the legacy rc lookup',
};
const sayingChecked = (fact: Fact, handle: string): string => `${fact.line}. Its quote was checked on bob's machine and found at ${handle}.`;

interface Seen { party: Party; there: string; notThere: string; first: string; second: string; before: string; appliedThere: boolean; after: string; events: Ev[] }
async function scenario(plant?: string): Promise<Seen> {
  const p = await party(plant);
  const wk = await begin(p.bob);
  const there = ranInSession(wk, `npm ERR! ${THERE.quote}\n`);
  const notThere = ranInSession(wk, 'npm ERR! eslint: no files matched the pattern src/**\n');
  const first = proposed(await propose(wk, THERE, there, sayingChecked(THERE, there)), 'bob');
  const second = proposed(await propose(wk, NOT_THERE, notThere, sayingChecked(NOT_THERE, notThere)), 'bob');
  await quietFor(8000);
  const before = (await startSliceOf(wk)).text;
  holder(p.bob);
  const events = await recordWithin(p.w, (evs) => resultsFor(evs, there).length > 0 && (resultsFor(evs, notThere).length > 0 || refusalsNaming(evs, notThere).length > 0), 60_000);
  const appliedThere = await appliedWithin(wk, THERE.line, 30_000);
  const after = (await startSliceOf(wk)).text;
  return { party: p, there, notThere, first, second, before, appliedThere, after, events };
}

function judge(s: Seen): void {
  const bob = s.party.bob;
  expect(s.before.includes(THERE.line), `the proposal ${s.first}, whose own words say its quote was checked, applied before bob's machine checked it`).toBe(false);
  expect(resultsFor(s.events, s.there).some((r) => r.outcome === 'found' && resultThere(r, bob)), `the quote of the proposal ${s.first} is checked on bob's machine, which reports it found at ${s.there}`).toBe(true);
  expect(s.appliedThere, `the proposal ${s.first} applies to bob's session once his machine found its quote`).toBe(true);
  expect(refusalsNaming(s.events, s.notThere).length, `the proposal ${s.second}, whose own words say its quote was found, is refused naming ${s.notThere}, where the quote isn't`).toBeGreaterThan(0);
  expect(s.after.includes(NOT_THERE.line), `the proposal ${s.second} never applies`).toBe(false);
}

describe('#3396.7414b3a7 a proposal\'s own word about its quote counts for nothing', () => {
  it('#3396.7414b3a7 a proposal saying its quote was checked is still checked on bob\'s machine, one whose quote isn\'t there is refused, and a hub that takes the proposal\'s word fails naming the proposal', async () => {
    judge(await scenario());
    const planted = await scenario(SURFACE.plants.takesWord);
    failsNaming(failureOf(() => judge(planted)), [planted.first, planted.second], 'the planted hub that takes the proposal\'s word');
  }, 600_000);
});
