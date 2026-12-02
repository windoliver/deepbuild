import { afterAll, describe, expect, it } from 'vitest';
import {
  appliedWithin, begin, cleanup, failsNaming, failureOf, history, holder, linesNaming, namesMachine, party, propose, proposed, quietFor, ranInSession, record,
  resultsFor, resultThere, SURFACE, startSliceOf,
  type Ev, type Fact, type Party, type Ran,
} from './helpers.ts';

afterAll(cleanup);

const FACT: Fact = {
  target: 'slice:shop-mail',
  line: 'Run mailpit on port 1025 for the shop signup tests',
  quote: 'signup confirmation never arrived: no SMTP server answered on localhost 1025',
};

interface Seen {
  party: Party; handle: string; proposal: string;
  heldAtBob: boolean; heldAtCarol: boolean; whileReachable: Ran; whileCut: Ran;
  appliedOnReturn: boolean; events: Ev[];
}
async function scenario(plant?: string): Promise<Seen> {
  const p = await party(plant);
  const wk = await begin(p.bob);
  const handle = ranInSession(wk, `npm ERR! ${FACT.quote}\n`);
  const proposal = proposed(await propose(wk, FACT, handle), 'bob');
  await quietFor(8000);
  const heldAtBob = !(await startSliceOf(wk)).text.includes(FACT.line);
  const heldAtCarol = !(await startSliceOf(await begin(p.carol))).text.includes(FACT.line);
  const whileReachable = await history(p.carol);
  p.bob.link.cut();
  holder(p.bob);
  await quietFor(8000);
  const whileCut = await history(p.carol);
  p.bob.link.restore();
  const appliedOnReturn = await appliedWithin(wk, FACT.line, 90_000);
  return { party: p, handle, proposal, heldAtBob, heldAtCarol, whileReachable, whileCut, appliedOnReturn, events: await record(p.w) };
}

const waitsFor = (r: Ran, s: Seen): boolean => linesNaming(r.stdout, [FACT.line, FACT.target, s.proposal]).some((l) => namesMachine(l, s.party.bob));

function judge(s: Seen): void {
  const bob = s.party.bob;
  expect(s.heldAtBob, `the change ${s.proposal} applied to bob's session before any machine reported on its quote`).toBe(true);
  expect(s.heldAtCarol, `the change ${s.proposal} applied to carol's session`).toBe(true);
  expect(waitsFor(s.whileReachable, s) && waitsFor(s.whileCut, s), `"What did you learn this week?" lists the held change ${s.proposal} on a line naming the machine it waits for, bob's (${bob.machineId.slice(0, 8)}), before and while his link is cut; it said: ${s.whileReachable.stdout.slice(0, 1200)} / then: ${s.whileCut.stdout.slice(0, 1200)} (stderr ${s.whileCut.stderr.slice(0, 600)})`).toBe(true);
  expect(s.appliedOnReturn, `once bob's link is back, his machine checks the quote and the change ${s.proposal} applies to his session`).toBe(true);
  expect(resultsFor(s.events, s.handle).some((r) => r.outcome === 'found' && resultThere(r, bob)), `the record holds a found result for ${s.handle} from bob's machine once it is back (change ${s.proposal})`).toBe(true);
}

describe('#3396.e7a771c7 a change whose quote\'s machine is away', () => {
  it('#3396.e7a771c7 the change is held, applies nowhere and names bob\'s machine, then applies once his link returns; hubs that apply it unchecked or refuse it while he is away fail naming the change', async () => {
    judge(await scenario());
    for (const plant of [SURFACE.plants.appliesUnchecked, SURFACE.plants.refusesAway]) {
      const planted = await scenario(plant);
      failsNaming(failureOf(() => judge(planted)), [planted.proposal], `the planted hub ${plant}`);
    }
  }, 900_000);
});
