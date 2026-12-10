import { describe, expect, it } from 'vitest';
import { STOPS } from '../85/helpers.ts';
import { droppedOnce, lateStop, refusalStop, sharedTask, typedOrNewer } from '../85/scenarios.ts';
import { continuesAfterRefusal, continuesAfterTyped, continuesTwice, keyedOnCause, taskPerSession } from '../85/plants.ts';
import { continuesStopWithNewer } from './wrong-cores.ts';

describe('stops that share one task', () => {
  it('#85.828d7241 a revoked sign-in that stopped five sessions shows as one task and resumes all five after /login', async () => {
    await sharedTask(STOPS.signIn(), 'a revoked sign-in');
  });

  it('#85.828d7241 a core that raises one sign-in task per session fails at the one shared task', async () => {
    await expect(sharedTask(STOPS.signIn(), 'a revoked sign-in', taskPerSession)).rejects.toThrow(/a revoked sign-in, five sessions stopped: the 5 sessions stopped by one cause share one task/);
  });

  it('#85.243cc63a sessions stopped by a spend limit share one task and resume within 30 s of its check passing, with nothing typed', async () => {
    await sharedTask(STOPS.spend(), 'a spend limit');
  });

  it('#85.243cc63a a core that raises one spend-limit task per session fails at the one shared task', async () => {
    await expect(sharedTask(STOPS.spend(), 'a spend limit', taskPerSession)).rejects.toThrow(/a spend limit, five sessions stopped: the 5 sessions stopped by one cause share one task/);
  });
});

describe('the one automatic continue', () => {
  it('#85.0840911e a dropped connection resumes once by itself', async () => {
    await droppedOnce();
  });

  it('#85.0840911e a core that continues the continued turn\'s second drop fails at resuming once', async () => {
    await expect(droppedOnce(continuesTwice)).rejects.toThrow(/no second automatic continue; it resumes once/);
  });

  it('#85.65bcfca8 a refusal gets no automatic continue, and a stop that only says "usage limit reached" is sent back like any other', async () => {
    await refusalStop();
  });

  it('#85.65bcfca8 a core that continues after a refusal fails at the refusal', async () => {
    await expect(refusalStop(continuesAfterRefusal)).rejects.toThrow(/the refusal \(stop \S+\) gets no automatic continue/);
  });

  it('#85.d96aabec a dropped-connection stop reaching the hub 9 hours after its stamp starts no continue, and one 2 minutes old continues once', async () => {
    await lateStop();
  });

  it('#85.d96aabec a rule keyed only on the cause fails at the stop 9 hours late', async () => {
    await expect(lateStop(keyedOnCause)).rejects.toThrow(/9 hours old by its stamp when it reached the hub, starts no automatic continue/);
  });

  it('#85.348d7b85 a dropped-connection stop followed within 10 minutes by a typed prompt or a newer stop starts no continue from it', async () => {
    await typedOrNewer();
  });

  it('#85.348d7b85 cores that continue after a typed prompt or from a stop with a newer one fail at that stop', async () => {
    await expect(typedOrNewer(continuesAfterTyped)).rejects.toThrow(/followed by a prompt you typed, starts no automatic continue/);
    await expect(typedOrNewer(continuesStopWithNewer)).rejects.toThrow(/followed by a newer stop \(\S+, a refusal\), starts no automatic continue from it/);
  });
});
