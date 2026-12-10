import { describe, expect, it } from 'vitest';
import { threadTask } from '../85/scenarios.ts';
import { closesOnAnyReply } from '../85/plants.ts';
import { closesOnYourPost, dropsThreadLink } from './wrong-cores.ts';

describe('a step you take in a chat app', () => {
  it('#85.e12ca936 after you post the test question, the task closes from the thread with nothing typed, and a missing or wrong bot reply sends it back with the thread link', async () => {
    await threadTask();
  });

  it('#85.e12ca936 cores that close on any reply, close on your post alone, or send back without the thread link fail at that step', async () => {
    await expect(threadTask(closesOnAnyReply)).rejects.toThrow(/the bot replied wrong: task \S+ stays open/);
    await expect(threadTask(closesOnYourPost)).rejects.toThrow(/you posted, and the bot has not replied: task \S+ stays open/);
    await expect(threadTask(dropsThreadLink)).rejects.toThrow(/you posted, and the bot has not replied: the send-back carries the thread link/);
  });
});
