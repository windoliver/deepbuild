import { describe, expect, it } from 'vitest';
import { MINUTE, SECOND, STOPS, T0 } from '../85/helpers.ts';
import { inOfflineWorld, type OfflineWorld } from './offline-world.ts';

const OFFLINE = ['S1', 'S2', 'S3'];
const RESUME_WITHIN = 30 * SECOND;

async function noAskRaised(w: OfflineWorld, when: string): Promise<void> {
  expect((await w.events('ask.created')).map((e) => e.id), `${when}: the offline stops raise no ask`).toEqual([]);
  expect(await w.asks.inbox(), `${when}: your inbox holds no task for the offline stops`).toEqual([]);
  expect(await w.asks.needsYou(), `${when}: nothing reaches Needs you`).toEqual([]);
}

const offlineWaitsForTry = (plant?: 'offline-spends-attempts'): Promise<void> =>
  inOfflineWorld(plant, async (w) => {
    const stops = new Map<string, string>();
    for (const [i, s] of OFFLINE.entries()) {
      await w.start(s);
      stops.set(s, await w.stop(s, { ...STOPS.vpn(), at: T0 + i * SECOND }));
    }
    await w.at(T0 + 5 * SECOND);
    await noAskRaised(w, 'just stopped');
    for (const s of OFFLINE) expect(await w.rowCause(s), `session ${s}'s row shows its stop as a server error`).toBe('timed_out');
    expect(await w.resumed(), 'no continue while the API host is unreachable').toEqual([]);

    for (const minutes of [1, 12, 30]) {
      w.tryApiHost(false, T0 + minutes * MINUTE);
      await w.at(T0 + minutes * MINUTE + 5 * SECOND);
      expect(await w.resumed(), `no continue while the API host is unreachable: the try ${minutes} min after the stops failed`).toEqual([]);
      await noAskRaised(w, `after the failed try ${minutes} min in`);
    }

    const reachedAt = T0 + 40 * MINUTE;
    w.tryApiHost(true, reachedAt);
    await w.at(reachedAt + 5 * SECOND);
    const resumed = await w.resumed();
    expect(resumed.map((c) => c.session).sort(), `every offline session continues within ${RESUME_WITHIN / SECOND} s of the try of the API host succeeding`).toEqual([...OFFLINE].sort());
    for (const c of resumed) {
      expect(c.stop, `session ${c.session} continues from its offline stop`).toBe(stops.get(c.session));
      expect(c.ts - reachedAt, `session ${c.session} continues within ${RESUME_WITHIN / SECOND} s of the try succeeding`).toBeLessThanOrEqual(RESUME_WITHIN);
      expect(c.task, `session ${c.session}'s continue closes no task`).toBeNull();
    }
    await noAskRaised(w, 'after the network came back');

    w.tryApiHost(true, reachedAt + MINUTE);
    await w.at(reachedAt + MINUTE + 5 * SECOND);
    await w.at(reachedAt + 20 * MINUTE);
    expect((await w.resumed()).map((c) => c.session).sort(), 'each offline session continues once only').toEqual([...OFFLINE].sort());
  });

const onlyTryAfterStopCounts = (): Promise<void> =>
  inOfflineWorld(undefined, async (w) => {
    await w.start('A');
    await w.start('B');
    const a = await w.stop('A', STOPS.vpn());
    await w.at(T0 + 5 * SECOND);
    w.tryApiHost(true, T0 + MINUTE);
    await w.at(T0 + MINUTE + 5 * SECOND);
    expect((await w.resumed('A')).map((c) => c.stop), `stop ${a} continues once after the try succeeds`).toEqual([a]);

    await w.at(T0 + 2 * MINUTE);
    const b = await w.stop('B', STOPS.vpn());
    await w.at(T0 + 2 * MINUTE + 5 * SECOND);
    await w.at(T0 + 3 * MINUTE);
    expect((await w.resumed('B')).map((c) => c.stop), `stop ${b} waits: the only successful try was made before it`).toEqual([]);
    w.tryApiHost(false, T0 + 4 * MINUTE);
    await w.at(T0 + 4 * MINUTE + 5 * SECOND);
    expect((await w.resumed('B')).map((c) => c.stop), `stop ${b} waits: the try made since it failed`).toEqual([]);
    await noAskRaised(w, `stop ${b} offline`);
    w.tryApiHost(true, T0 + 5 * MINUTE);
    await w.at(T0 + 5 * MINUTE + 5 * SECOND);
    expect((await w.resumed('B')).map((c) => c.stop), `stop ${b} continues once after a try made since it succeeds`).toEqual([b]);
  });

describe('an offline Mac: a stop on an unreachable API host', () => {
  it('#85.0fa0b6d4 offline stops raise no ask, wait through failed tries, and continue once within 30 s of a try of the API host succeeding', async () => {
    await offlineWaitsForTry();
  });

  it('#85.0fa0b6d4 only a successful try made since the stop continues it, and a core that continues before any try fails', async () => {
    await onlyTryAfterStopCounts();
    await expect(offlineWaitsForTry('offline-spends-attempts')).rejects.toThrow(/no continue while the API host is unreachable/);
  });
});
