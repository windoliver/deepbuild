import { describe, expect, test } from 'vitest';
import type { AsksPlant } from '../../../packages/asks/src/index.ts';
import { MINUTE, SECOND, STOPS, T0 } from '../85/helpers.ts';
import { droppedOnce, lateStop, refusalStop, RESUME_WITHIN, sharedTask, threadTask, typedOrNewer } from '../85/scenarios.ts';
import { closesOnAnyReply, continuesAfterRefusal, continuesAfterTyped, continuesTwice, keyedOnCause, taskPerSession } from '../85/plants.ts';
import { failureOf, openOfflineWorld } from './helpers.ts';

const OFFLINE = ['V1', 'V2', 'V3'];

const offlineWaitsThenContinuesOnce = async (plant?: AsksPlant): Promise<void> => {
  const w = await openOfflineWorld(plant);
  try {
    const stops = new Map<string, string>();
    for (const [i, s] of OFFLINE.entries()) {
      await w.start(s);
      stops.set(s, await w.stop(s, { ...STOPS.vpn(), at: T0 + i * SECOND }));
    }
    await w.at(T0 + 3 * SECOND);
    const nothingYet = async (when: string): Promise<void> => {
      expect(await w.continued(), `${when}: an offline Mac gets no continue while it waits`).toEqual([]);
      expect(await w.events('ask.created'), `${when}: an offline Mac raises no ask`).toEqual([]);
      expect(await w.asks.needsYou(), `${when}: nothing reaches Needs you`).toEqual([]);
      for (const s of OFFLINE) expect((await w.sessionRow(s))?.cause, `${when}: session ${s}'s row shows its stop's cause`).toBe('timed_out');
    };
    await nothingYet('stopped offline');
    w.tried(true, T0 - 5 * SECOND);
    await w.at(T0 + 10 * SECOND);
    await nothingYet('a try of the API host that started before the stops succeeded');
    w.tried(false, T0 + MINUTE);
    await w.at(T0 + MINUTE + 2 * SECOND);
    await nothingYet('a try of the API host since the stops failed');
    const reachedAt = T0 + 5 * MINUTE;
    w.tried(true, reachedAt);
    await w.at(reachedAt + RESUME_WITHIN);
    const resumed = await w.continued();
    expect(resumed.map((c) => c.session).sort(), `each offline session continues once within ${RESUME_WITHIN / SECOND} s of a try of the API host since its stop succeeding`).toEqual([...OFFLINE].sort());
    for (const c of resumed) expect(c.stop, `session ${c.session} continues from its offline stop`).toBe(stops.get(c.session));
    expect(await w.events('ask.created'), 'the network coming back raised no ask either').toEqual([]);
    w.tried(true, reachedAt + MINUTE);
    await w.at(reachedAt + MINUTE + 5 * SECOND);
    expect((await w.continued()).map((c) => c.session).sort(), 'each offline session continues once, not again on the next successful try').toEqual([...OFFLINE].sort());
  } finally {
    await w.close();
  }
};

describe('sessions stopped by one block share one task and resume when its check passes', () => {
  test('#85.828d7241 a revoked sign-in that stopped five sessions shows as one task and resumes all five, and a core raising a task per session fails at the one task', async () => {
    await sharedTask(STOPS.signIn(), 'a revoked sign-in');
    expect(await failureOf(() => sharedTask(STOPS.signIn(), 'a revoked sign-in', taskPerSession)), 'a task per session fails the shared sign-in task').toContain('share one task');
  });

  test('#85.243cc63a sessions stopped by a spend limit share one task and resume within 30 s of its check passing, and a core raising a task per session fails at the one task', async () => {
    await sharedTask(STOPS.spend(), 'a spend limit');
    expect(await failureOf(() => sharedTask(STOPS.spend(), 'a spend limit', taskPerSession)), 'a task per session fails the shared spend-limit task').toContain('share one task');
  });
});

describe('an offline Mac waits for the API host with no ask', () => {
  test('#85.0fa0b6d4 sessions stopped with the API host unreachable raise no task or ask and continue once within 30 s of a try since the stop succeeding, and a flow that continues while offline fails', async () => {
    await offlineWaitsThenContinuesOnce();
    expect(await failureOf(() => offlineWaitsThenContinuesOnce('offline-spends-attempts')), 'a flow that continues while offline fails the wait').toContain('an offline Mac gets no continue while it waits');
  });
});

describe('the automatic continue', () => {
  test('#85.0840911e a dropped connection resumes once by itself, and a core that continues the continued turn again fails at the second continue', async () => {
    await droppedOnce();
    expect(await failureOf(() => droppedOnce(continuesTwice)), 'a second continue fails').toContain('no second automatic continue');
  });

  test('#85.65bcfca8 a refusal gets no automatic continue and a stop that only says "usage limit reached" is sent back like any other, and a core that continues a refusal fails at the refusal', async () => {
    await refusalStop();
    expect(await failureOf(() => refusalStop(continuesAfterRefusal)), 'a continued refusal fails').toContain('gets no automatic continue');
  });

  test('#85.d96aabec a dropped-connection stop reaching the hub 9 hours after its stamp starts no continue while one 2 minutes late continues once, and a rule keyed only on the cause fails at the late stop', async () => {
    await lateStop();
    expect(await failureOf(() => lateStop(keyedOnCause)), 'a rule keyed only on the cause fails').toContain('9 hours old by its stamp when it reached the hub, starts no automatic continue');
  });

  test('#85.348d7b85 a dropped-connection stop followed by a prompt you typed or a newer stop starts no continue from it, and a core that continues after your prompt fails at the typed prompt', async () => {
    await typedOrNewer();
    expect(await failureOf(() => typedOrNewer(continuesAfterTyped)), 'a continue after your prompt fails').toContain('followed by a prompt you typed, starts no automatic continue');
  });
});

describe('a step you take in a chat app', () => {
  test('#85.e12ca936 the test-question task closes from the thread without you typing and a missing or wrong bot reply sends it back with the thread link, and a check closing on any reply fails at the wrong reply', async () => {
    await threadTask();
    expect(await failureOf(() => threadTask(closesOnAnyReply)), 'closing on any reply fails').toContain('the bot replied wrong');
  });
});
