import { describe, test } from 'vitest';
import { STOPS } from '../85/helpers.ts';
import { sharedTask } from '../85/scenarios.ts';

describe('sessions one block stopped share one task and resume when its check passes', () => {
  test('#85.828d7241 a revoked sign-in that stopped five sessions shows as one task and resumes all five after /login', async () => {
    await sharedTask(STOPS.signIn(), 'a revoked sign-in');
  });

  test('#85.243cc63a five sessions stopped by a spend limit share one task and resume within 30 s of its check passing, with nothing typed', async () => {
    await sharedTask(STOPS.spend(), 'a spend limit');
  });
});
