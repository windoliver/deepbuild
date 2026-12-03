import { describe, test } from 'vitest';
import { droppedOnce, lateStop, refusalStop, typedOrNewer } from '../85/scenarios.ts';

describe('the one automatic continue', () => {
  test('#85.0840911e a dropped connection resumes once by itself, and the continued turn dropping again gets no second continue', async () => {
    await droppedOnce();
  });

  test('#85.65bcfca8 a refusal stop gets no automatic continue, and a stop whose last message only says "usage limit reached" raises no task and is sent back like any other', async () => {
    await refusalStop();
  });

  test('#85.d96aabec a dropped-connection stop reaching the hub 9 hours after its stamp starts no continue and reaches no one, while one 2 minutes after its stamp continues once', async () => {
    await lateStop();
  });

  test('#85.348d7b85 a dropped-connection stop followed within 10 minutes by a typed prompt or a newer stop of its session starts no continue from it', async () => {
    await typedOrNewer();
  });
});
