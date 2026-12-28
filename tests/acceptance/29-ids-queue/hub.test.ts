import { afterAll, describe, expect, it } from 'vitest';
import { allEvents, cleanup, decision, expectTask, Session, settle, shown, stopHub, type Hub, type Ran } from '../29/h-d.ts';
import { cartWorld, delayed, HOLDS, JOURNEY, lockedAfter, proceeds, PROMPT, QUESTION, REPRO, runsOf, startHubWith, TYPECHECK } from './hub.ts';

afterAll(cleanup, 60_000);
const ID = '#29.922912ad';
const QUIET_MS = 10_000;

async function stopOnce(o: { edit: [string, string]; words: string; sorter: string; repro?: boolean }): Promise<{ hub: Hub; reply: Ran }> {
  const w = cartWorld({ repro: o.repro === true }, { journey: delayed(2000, '18') });
  const hub = await startHubWith(w, { DEEP_HUB_TEST_SORTER: o.sorter });
  const s = new Session(w);
  await s.start();
  await s.typed(PROMPT);
  expectTask(await lockedAfter(hub, `${ID}:`), s, PROMPT, `${ID}:`);
  await s.read('src/cart.ts');
  await s.edit('src/cart.ts', o.edit[0], o.edit[1]);
  return { hub, reply: await s.stop(o.words) };
}
const journeyStarted = (hub: Hub) => settle(hub, (ev) => runsOf(ev, 'run.started', JOURNEY).length > 0, QUIET_MS);

describe(`${ID} through the hub: a "proceed" and a send-back on the typecheck or the reproduction check start no journey; a green stop whose reply ends the turn starts one when its fast-lane checks end`, { timeout: 400_000 }, () => {
  it('a green stop answered "proceed", with a slot free, starts no journey', async () => {
    const { hub, reply } = await stopOnce({ edit: ["'$18.00'", "'$18.01'"], words: QUESTION, sorter: proceeds(QUESTION) });
    try {
      expect(decision(reply), `the stop answered "proceed" goes on: ${shown(reply)}`).toBe('deny');
      expect(reply.stdout, 'its reply is the proceed').toContain('proceed');
      const events = await settle(hub, (ev) => runsOf(ev, 'run.finished', TYPECHECK).length > 0, 60_000);
      expect(runsOf(events, 'run.finished', TYPECHECK).map((e) => e.data.outcome), 'the stop is green: its typecheck passed').toEqual(['passed']);
      const after = await journeyStarted(hub);
      expect(runsOf(after, 'run.started', JOURNEY).map((e) => `${e.data.run} for ${e.data.claim}`), 'the stop answered "proceed" must start no journey').toEqual([]);
    } finally { await stopHub(hub); }
  });

  it('a stop sent back on its typecheck starts no journey', async () => {
    const { hub, reply } = await stopOnce({ edit: ["'$18.00';", "'$18.01';\nexport const typo: number = BROKEN;"], words: 'Done.', sorter: HOLDS });
    try {
      expect(decision(reply), `the stop is sent back on its typecheck: ${shown(reply)}`).toBe('deny');
      expect(reply.stdout).toContain(TYPECHECK);
      const events = await journeyStarted(hub);
      expect(runsOf(events, 'run.finished', TYPECHECK).map((e) => e.data.outcome), 'its typecheck failed').toEqual(['failed']);
      expect(runsOf(events, 'run.started', JOURNEY).map((e) => `${e.data.run} for ${e.data.claim}`), 'the stop sent back on its typecheck must start no journey').toEqual([]);
    } finally { await stopHub(hub); }
  });

  it('a stop sent back on its reproduction check starts no journey', async () => {
    const { hub, reply } = await stopOnce({ edit: ["'$18.00'", "'$18.05'"], words: 'Done.', sorter: HOLDS, repro: true });
    try {
      expect(decision(reply), `the stop is sent back on its reproduction check: ${shown(reply)}`).toBe('deny');
      expect(reply.stdout).toContain(REPRO);
      const events = await journeyStarted(hub);
      expect(runsOf(events, 'run.finished', REPRO).map((e) => e.data.outcome), 'its reproduction check failed').toEqual(['failed']);
      expect(runsOf(events, 'run.started', JOURNEY).map((e) => `${e.data.run} for ${e.data.claim}`), 'the stop sent back on its reproduction check must start no journey').toEqual([]);
    } finally { await stopHub(hub); }
  });

  it('a green stop whose reply ends the turn starts the journey once its fast-lane checks have ended', async () => {
    const { hub, reply } = await stopOnce({ edit: ["'$18.00'", "'$18.01'"], words: 'Done.', sorter: HOLDS });
    try {
      expect(decision(reply), `the green stop's reply ends the turn: ${shown(reply)}`).toBe('allow');
      const events = await settle(hub, (ev) => runsOf(ev, 'run.started', JOURNEY).length > 0, 90_000);
      const started = runsOf(events, 'run.started', JOURNEY);
      const typecheck = runsOf(events, 'run.finished', TYPECHECK);
      expect(started.length, 'the green stop that ends the turn starts one journey').toBe(1);
      expect(started[0]!.data.lane, 'in the slow lane').toBe('slow');
      expect(typecheck.map((e) => e.data.outcome), 'its typecheck ran in the hold and passed').toEqual(['passed']);
      expect(started[0]!.log_pos, `the journey starts only once the fast-lane typecheck has ended (${typecheck[0]?.log_pos} before ${started[0]!.log_pos})`).toBeGreaterThan(typecheck[0]!.log_pos);
      expect((await allEvents(hub)).filter((e) => e.kind === 'run.started' && e.data.check === JOURNEY).length, 'and only one').toBe(1);
    } finally { await stopHub(hub); }
  });
});
