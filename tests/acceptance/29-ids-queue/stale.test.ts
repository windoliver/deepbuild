import { afterAll, describe, expect, it } from 'vitest';
import { allEvents, cleanup, decision, expectTask, Session, settle, shown, stopHub, type Ev, type Hub, type Ran } from '../29/h-d.ts';
import { cartWorld, claimOfRun, claimsOf, delayed, HOLDS, JOURNEY, LATER, lockedAfter, proceeds, PROMPT, QUESTION, runsOf, startHubWith, TYPECHECK, UNIT } from './hub.ts';

afterAll(cleanup, 60_000);
const ID = '#29.652fc1f7';
const JOURNEY_RUN_MS = 45_000;
const UNIT_RUN_MS = 15_000;
const SENT = 'DeepBuild sent this claim back';

function must(ok: boolean, why: string): asserts ok {
  if (!ok) throw Error(`BLOCKED: ${why}`);
}
async function begun(hub: Hub, s: Session): Promise<void> {
  await s.start();
  await s.typed(PROMPT);
  expectTask(await lockedAfter(hub, `${ID}:`), s, PROMPT, `${ID}:`);
  await s.read('src/cart.ts');
}
const after = (events: readonly Ev[], pos: number, kind: string): Ev[] => events.filter((e) => e.log_pos > pos && e.kind === kind);
const short = (sha: unknown): string => String(sha ?? '').slice(0, 7);

describe(`${ID} through the hub: in the four-stop run the first snapshot's journey FAIL lands when the fourth claim is the newest; the session is neither woken nor sent back, the FAIL is the first claim's, which reads stale, and the fourth claim's line names it with its snapshot`, { timeout: 600_000 }, () => {
  it('the journey FAIL on the first snapshot is recorded on the first claim, reads stale, sends nothing back, and the fourth claim\'s line names it with its snapshot, 3 stops back', async () => {
    const w = cartWorld({}, { journey: delayed(JOURNEY_RUN_MS, 'v4') });
    const hub = await startHubWith(w, { DEEP_HUB_TEST_SORTER: proceeds(QUESTION) });
    try {
      const s = new Session(w);
      await begun(hub, s);
      await s.edit('src/cart.ts', "'$18.00';", "'$18.01'; // v1");
      const first: Ran = await s.stop('Done.');
      must(decision(first) === 'allow', `the first stop, green, must end the turn: ${shown(first)}`);
      const going = await settle(hub, (ev) => runsOf(ev, 'run.started', JOURNEY).length > 0, 60_000);
      must(runsOf(going, 'run.started', JOURNEY).length === 1, 'the first snapshot\'s journey must start once the first stop ends its turn');
      await s.typed(LATER);
      await s.edit('src/cart.ts', '// v1', '// v2');
      const second = await s.stop(QUESTION);
      must(decision(second) === 'deny' && second.stdout.includes('proceed'), `the second stop, green, must be answered "proceed": ${shown(second)}`);
      await s.edit('src/cart.ts', '// v2', '// v3\nexport const typo: number = BROKEN;');
      const third = await s.stop('Done.');
      must(decision(third) === 'deny' && third.stdout.includes(TYPECHECK), `the third stop must be sent back on its typecheck: ${shown(third)}`);
      await s.edit('src/cart.ts', '// v3\nexport const typo: number = BROKEN;', '// v4');
      const fourth = await s.stop('Done.');
      must(decision(fourth) === 'allow', `the fourth stop, green, must end the turn: ${shown(fourth)}`);
      const stops = await allEvents(hub);
      const claims = claimsOf(stops, s.id);
      must(claims.length === 4, `the four stops must make four claims: ${claims.join(', ')}`);
      const journey1 = runsOf(stops, 'run.started', JOURNEY, claims[0]);
      must(journey1.length === 1 && runsOf(stops, 'run.finished', JOURNEY, claims[0]).length === 0, 'the first snapshot\'s journey must still be running at the fourth stop');
      const events = await settle(hub, (ev) => runsOf(ev, 'run.finished', JOURNEY, claims[0]).length > 0, JOURNEY_RUN_MS + 60_000);
      const failed = runsOf(events, 'run.finished', JOURNEY, claims[0]);
      expect(failed.map((e) => e.data.outcome), 'the first snapshot\'s journey FAIL is recorded on the first claim').toEqual(['failed']);
      expect(runsOf(events, 'run.finished', JOURNEY).filter((e) => e.data.outcome === 'failed').map((e) => claimOfRun(events, e.data.run)), 'and on no other claim').toEqual([claims[0]]);
      expect(events.filter((e) => e.kind === 'run.stale' && e.data.check === JOURNEY).map((e) => String(e.data.claim).replace(/^claim:/, '')), 'the first claim\'s journey reads stale').toEqual([claims[0]]);
      const at = failed[0]!.log_pos;
      expect(after(events, at, 'claim.sent_back').map((e) => e.data.claim), 'the stale FAIL sends no claim back').toEqual([]);
      const told = await s.typed(LATER);
      const line = `FAIL on ${short(journey1[0]!.data.commit)}, 3 stops back`;
      expect(told.stdout, `the session is not sent back on the stale FAIL: ${shown(told)}`).not.toContain(SENT);
      expect(told.stdout, `the fourth claim's line names the stale FAIL with its snapshot: "${line}"`).toContain(line);
      expect(after(await allEvents(hub), at, 'claim.sent_back').map((e) => e.data.claim), 'nor later').toEqual([]);
    } finally { await stopHub(hub); }
  });
});

describe(`${ID} through the hub: a unit check's FAIL that lands for a claim and waits for delivery at the next tool call is not sent back at the hold of a stop that changed that check's inputs first`, { timeout: 400_000 }, () => {
  it('the stale unit FAIL is not sent back at the new stop\'s hold', async () => {
    const w = cartWorld({ unit: true, journeyMs: 300_000 }, { journey: delayed(1000, '18'), unit: delayed(UNIT_RUN_MS, 'fixed') });
    const hub = await startHubWith(w, { DEEP_HUB_TEST_SORTER: HOLDS });
    try {
      const s = new Session(w);
      await begun(hub, s);
      await s.edit('src/cart.ts', "'$18.00';", "'$18.01';");
      const first = await s.stop('Done.');
      must(decision(first) === 'allow', `the first stop, green, must end the turn: ${shown(first)}`);
      const going = await settle(hub, (ev) => runsOf(ev, 'run.started', UNIT).length > 0, 60_000);
      const claimA = claimsOf(going, s.id)[0];
      must(claimA !== undefined && runsOf(going, 'run.started', UNIT, claimA).length === 1, 'the unit check must start on the first claim once its stop ends the turn');
      await s.typed(LATER);
      must(runsOf(await allEvents(hub), 'run.finished', UNIT, claimA).length === 0, 'the unit check must still be running when the agent changes its inputs');
      await s.edit('src/cart.ts', "'$18.01';", "'$18.01'; // fixed");
      const landed = await settle(hub, (ev) => runsOf(ev, 'run.finished', UNIT, claimA).length > 0, UNIT_RUN_MS + 60_000);
      must(runsOf(landed, 'run.finished', UNIT, claimA).map((e) => e.data.outcome).join() === 'failed', `the unit check's FAIL must land on the first claim: ${runsOf(landed, 'run.finished', UNIT, claimA).map((e) => e.data.outcome).join() || 'no end'}`);
      const at = runsOf(landed, 'run.finished', UNIT, claimA)[0]!.log_pos;
      const second = await s.stop('Done.');
      expect(second.stdout, `the stop that changed the unit check's inputs is not sent back on the first claim's FAIL: ${shown(second)}`).not.toContain(UNIT);
      expect(decision(second), `its hold sends nothing back: ${shown(second)}`).toBe('allow');
      expect(after(await allEvents(hub), at, 'claim.sent_back').map((e) => e.data.claim), 'no claim is sent back on the stale FAIL').toEqual([]);
    } finally { await stopHub(hub); }
  });
});
