import { describe, test } from 'vitest';
import { threadTask } from '../85/scenarios.ts';

describe('a step you take in your chat app', () => {
  test('#85.e12ca936 after you post the test question the task closes from the thread with nothing typed, and a missing or wrong bot reply sends it back with the thread link', async () => {
    await threadTask();
  });
});
