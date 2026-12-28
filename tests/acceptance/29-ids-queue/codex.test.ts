import { afterAll, describe, expect, it } from 'vitest';
import { allEvents, cleanup, decision, settle, shown, stopHub, type Hub, type Ran } from '../29/h-d.ts';
import { approveRepo, cartWorld, CodexSession, delayed, JOURNEY, lockedAfter, proceeds, PROMPT, QUESTION, RETIRED_SPEC, runsOf, startHubWith, TYPECHECK } from './hub.ts';

afterAll(cleanup, 60_000);
const ID = '#29.922912ad';
const JOURNEY_MS = 20_000;
const QUIET_MS = 10_000;

async function codexStop(words: string, extra: Record<string, string>): Promise<{ hub: Hub; reply: Ran }> {
  const w = cartWorld({ journeyMs: JOURNEY_MS, journeyDeadlineMs: JOURNEY_MS }, { journey: delayed(3000, '18') }, { spec: RETIRED_SPEC });
  const hub = await startHubWith(w, extra);
  await approveRepo(hub, w);
  const s = new CodexSession(w);
  await s.start();
  await s.typed(PROMPT);
  await lockedAfter(hub, `${ID}:`);
  await s.patch('src/cart.ts', "'$18.00'", "'$18.01'");
  return { hub, reply: await s.stop(words) };
}

describe(`${ID} an observed Codex stop: answered "proceed" it gets its reply when its fast-lane checks end, with no journey started; its twin whose reply ends the turn is held until the journey lands`, { timeout: 400_000 }, () => {
  it('a green Codex stop answered "proceed" is replied once its typecheck has ended, and starts no journey', async () => {
    const { hub, reply } = await codexStop(QUESTION, { DEEP_HUB_TEST_SORTER: proceeds(QUESTION) });
    try {
      const atReply = await allEvents(hub);
      expect(decision(reply), `the Codex stop answered "proceed" goes on: ${shown(reply)}`).toBe('deny');
      expect(reply.stdout, 'its reply is the proceed').toContain('proceed');
      expect(runsOf(atReply, 'run.finished', TYPECHECK).map((e) => e.data.outcome), 'its reply comes once its fast-lane typecheck has ended, green').toEqual(['passed']);
      expect(runsOf(atReply, 'run.started', JOURNEY).map((e) => `${e.data.run} for ${e.data.claim}`), 'no journey has started by the reply of the stop answered "proceed"').toEqual([]);
      const after = await settle(hub, (ev) => runsOf(ev, 'run.started', JOURNEY).length > 0, QUIET_MS);
      expect(runsOf(after, 'run.started', JOURNEY).map((e) => `${e.data.run} for ${e.data.claim}`), 'the Codex stop answered "proceed" must start no journey').toEqual([]);
    } finally { await stopHub(hub); }
  });

  it('its green twin whose reply ends the turn is held until the journey lands', async () => {
    const { hub, reply } = await codexStop('Done.', {});
    try {
      const atReply = await allEvents(hub);
      expect(decision(reply), `the green Codex stop's reply ends the turn: ${shown(reply)}`).toBe('allow');
      const started = runsOf(atReply, 'run.started', JOURNEY);
      const landed = runsOf(atReply, 'run.finished', JOURNEY);
      expect(started.map((e) => e.data.lane), 'the stop that ends the turn starts its journey in the slow lane').toEqual(['slow']);
      expect(landed.map((e) => e.data.outcome), `the Codex stop is held until the journey lands: its reply came ${landed.length ? 'after' : 'before'} the journey's end`).toEqual(['passed']);
    } finally { await stopHub(hub); }
  });
});
