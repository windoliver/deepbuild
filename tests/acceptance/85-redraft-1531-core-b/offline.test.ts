import { describe, expect, test } from 'vitest';
import { inWorld, MINUTE, openTasks, SECOND, STOPS, T0, type World } from '../85/helpers.ts';
import { RESUME_WITHIN } from '../85/scenarios.ts';
import { reopenAsksWithNetwork, TriedNetwork } from './network.ts';

const OFFLINE = ['S1', 'S2', 'S3'];

async function stopAllOffline(w: World, network: TriedNetwork): Promise<Map<string, string>> {
  await reopenAsksWithNetwork(w, network);
  const stops = new Map<string, string>();
  for (const [i, s] of OFFLINE.entries()) {
    await w.start(s, `T${i + 1}`);
    stops.set(s, await w.stop(s, { ...STOPS.vpn(), at: T0 + i * SECOND }));
  }
  await w.at(T0 + 5 * SECOND);
  return stops;
}

async function noAskRaised(w: World, what: string): Promise<void> {
  expect((await w.events('ask.created')).map((e) => e.id), `${what}: an offline Mac raises no ask`).toEqual([]);
  expect((await openTasks(w)).map((r) => r.ask), `${what}: no task opens for the offline Mac`).toEqual([]);
  expect((await w.asks.needsYou()).map((c) => c.ask), `${what}: nothing reaches Needs you`).toEqual([]);
}

describe('an offline Mac waits with no ask and carries on once the API host answers', () => {
  test('#85.0fa0b6d4 sessions stopped on an unreachable API host raise no ask, start no continue and read offline while every try fails', async () => {
    await inWorld(undefined, async (w) => {
      const network = new TriedNetwork();
      await stopAllOffline(w, network);
      for (const at of [T0 + 10 * SECOND, T0 + 5 * MINUTE, T0 + 10 * MINUTE]) {
        network.tried(at, false);
        await w.at(at + 5 * SECOND);
        expect(await w.continued(), `with the API host still unreachable at ${(at - T0) / SECOND} s, no session continues`).toEqual([]);
        await noAskRaised(w, `offline at ${(at - T0) / SECOND} s`);
      }
      for (const s of OFFLINE) expect((await w.sessionRow(s))?.cause, `session ${s}'s row reads that the Mac is offline`).toBe('offline');
    });
  });

  test('#85.0fa0b6d4 sessions stopped offline continue once each within 30 s of a try of the API host made since the stop succeeding, and never on an earlier try', async () => {
    await inWorld(undefined, async (w) => {
      const network = new TriedNetwork();
      const stops = await stopAllOffline(w, network);
      network.tried(T0 - SECOND, true);
      await w.at(T0 + 10 * SECOND);
      expect(await w.continued(), 'a try that started before the stops and reached the host resumes no session').toEqual([]);
      network.tried(T0 + 15 * SECOND, false);
      await w.at(T0 + 20 * SECOND);
      expect(await w.continued(), 'a failed try resumes no session').toEqual([]);
      const reachedAt = T0 + 2 * MINUTE;
      network.tried(reachedAt, true);
      await w.at(reachedAt + 5 * SECOND);
      const resumed = await w.continued();
      expect(resumed.map((c) => c.session).sort(), 'every offline session continues once the API host is reached').toEqual([...OFFLINE].sort());
      for (const c of resumed) {
        expect(c.stop, `session ${c.session} continues from its offline stop`).toBe(stops.get(c.session));
        expect(c.task, `session ${c.session}'s continue closes no task`).toBeNull();
        expect(c.ts - reachedAt, `session ${c.session} continues within ${RESUME_WITHIN / SECOND} s of the try succeeding`).toBeLessThanOrEqual(RESUME_WITHIN);
      }
      network.tried(T0 + 3 * MINUTE, true);
      await w.at(T0 + 3 * MINUTE + 5 * SECOND);
      expect((await w.continued()).map((c) => c.session).sort(), 'a later successful try continues no session a second time').toEqual([...OFFLINE].sort());
      await noAskRaised(w, 'back online');
    });
  });
});
