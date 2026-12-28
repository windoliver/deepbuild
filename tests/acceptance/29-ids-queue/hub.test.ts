// #29's AC28 through a running hub: Claude Code stops fired through the real deep-hook, the stop's reply as the hub gives
// it (StopReply: a "proceed", a send-back, or a reply that ends the turn), and the runs the hub records (README).
import { afterAll, describe, expect, it } from 'vitest';
import { allEvents, cleanup, decision, expectTask, lockedFor, Session, settle, shown, sleep, stopHub, type Ev, type Hub } from '../29/h-d.ts';
import { cartWorld, draft, JOURNEY, PROMPT, REPRO, startHubWith, TYPECHECK } from './hub.ts';

afterAll(cleanup, 60_000);
const QUESTION = 'Shall I also update the receipt template?';
const ID = '#29.922912ad';
const runsOf = (events: readonly Ev[], kind: 'run.started' | 'run.finished', check: string): Ev[] => events.filter((e) => e.kind === kind && e.data.check === check);

/** A session in its own hub and world: the prompt, its definition locked, the agent's edit, then its stop with `words`. */
async function stopOnce(o: { edit: [string, string]; words: string; sorter?: boolean; repro?: boolean }): Promise<{ hub: Hub; s: Session; reply: Awaited<ReturnType<Session['stop']>>; stopAt: number }> {
  const w = cartWorld([draft({ repro: o.repro === true })]);
  const hub = await startHubWith(w, o.sorter ? { DEEP_HUB_TEST_SORTER: JSON.stringify({ rule: 'R-go-on', answer: 'proceed' }) } : {});
  const s = new Session(w);
  await s.start();
  await s.typed(PROMPT);
  const events = await settle(hub, (ev) => ev.some((e) => e.kind === 'definition.locked'), 120_000);
  const ref = expectTask(events, s, PROMPT, `${ID}:`);
  if (!lockedFor(events, ref).length) throw Error(`BLOCKED: the definition for "${PROMPT}" never locked: ${events.filter((e) => e.kind.startsWith('definition.')).map((e) => e.kind).join(', ')}`);
  await s.read('src/cart.ts');
  await s.edit('src/cart.ts', o.edit[0], o.edit[1]);
  const stopAt = Date.now();
  const reply = await s.stop(o.words);
  return { hub, s, reply, stopAt };
}

describe(`${ID} through the hub: a "proceed" and a send-back on the typecheck or the reproduction check start no journey; a green stop whose reply ends the turn starts one when its fast-lane checks end`, { timeout: 400_000 }, () => {
  it('a green stop answered "proceed", with a slot free, starts no journey', async () => {
    const { hub, reply } = await stopOnce({ edit: ["'$18.00'", "'$18.01'"], words: QUESTION, sorter: true });
    try {
      expect(decision(reply), `the stop answered "proceed" goes on: ${shown(reply)}`).toBe('deny');
      expect(reply.stdout, 'its reply is the proceed').toContain('proceed');
      const events = await settle(hub, (ev) => runsOf(ev, 'run.finished', TYPECHECK).length > 0, 60_000);
      expect(runsOf(events, 'run.finished', TYPECHECK).map((e) => e.data.outcome), 'the stop is green: its typecheck passed').toEqual(['passed']);
      await sleep(10_000);
      const after = await allEvents(hub);
      expect(runsOf(after, 'run.started', JOURNEY).map((e) => `${e.data.run} for ${e.data.claim}`), 'the stop answered "proceed" must start no journey').toEqual([]);
    } finally { await stopHub(hub); }
  });

  it('a stop sent back on its typecheck starts no journey', async () => {
    const { hub, reply } = await stopOnce({ edit: ["'$18.00';", "'$18.01';\nexport const typo: number = BROKEN;"], words: 'Done.' });
    try {
      expect(decision(reply), `the stop is sent back on its typecheck: ${shown(reply)}`).toBe('deny');
      expect(reply.stdout).toContain('typecheck');
      await sleep(10_000);
      const events = await allEvents(hub);
      expect(runsOf(events, 'run.finished', TYPECHECK).map((e) => e.data.outcome), 'its typecheck failed').toEqual(['failed']);
      expect(runsOf(events, 'run.started', JOURNEY).map((e) => `${e.data.run} for ${e.data.claim}`), 'the stop sent back on its typecheck must start no journey').toEqual([]);
    } finally { await stopHub(hub); }
  });

  it('a stop sent back on its reproduction check starts no journey', async () => {
    const { hub, reply } = await stopOnce({ edit: ["'$18.00'", "'$18.05'"], words: 'Done.', repro: true });
    try {
      expect(decision(reply), `the stop is sent back on its reproduction check: ${shown(reply)}`).toBe('deny');
      expect(reply.stdout).toContain('repro');
      await sleep(10_000);
      const events = await allEvents(hub);
      expect(runsOf(events, 'run.finished', REPRO).map((e) => e.data.outcome), 'its reproduction check failed').toEqual(['failed']);
      expect(runsOf(events, 'run.started', JOURNEY).map((e) => `${e.data.run} for ${e.data.claim}`), 'the stop sent back on its reproduction check must start no journey').toEqual([]);
    } finally { await stopHub(hub); }
  });

  it('a green stop whose reply ends the turn starts the journey once its fast-lane checks have ended', async () => {
    const { hub, reply } = await stopOnce({ edit: ["'$18.00'", "'$18.01'"], words: 'Done.' });
    try {
      expect(decision(reply), `the green stop's reply ends the turn: ${shown(reply)}`).toBe('allow');
      const events = await settle(hub, (ev) => runsOf(ev, 'run.started', JOURNEY).length > 0, 90_000);
      const started = runsOf(events, 'run.started', JOURNEY);
      const typecheck = runsOf(events, 'run.finished', TYPECHECK);
      expect(started.length, 'the green stop that ends the turn starts one journey').toBe(1);
      expect(started[0]!.data.lane, 'in the slow lane').toBe('slow');
      expect(typecheck.length, 'its typecheck ran in the hold').toBe(1);
      expect(started[0]!.log_pos, `the journey starts only once the fast-lane typecheck has ended (${typecheck[0]?.log_pos} before ${started[0]!.log_pos})`).toBeGreaterThan(typecheck[0]!.log_pos);
    } finally { await stopHub(hub); }
  });
});
