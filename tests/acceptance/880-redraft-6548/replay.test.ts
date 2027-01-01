import { afterEach, test } from 'vitest';
import { cleanup } from '../880/helpers.ts';
import { replayedSignaturesInAFixedWorld } from './scenario.ts';

afterEach(cleanup, 60_000);

test('#880.64e218e8 in a world whose setup no installed agent changes and no installer reaches, valid signatures captured for an earlier ask, over an earlier nonce and at an older revision are refused naming the ask; a fresh one counts', async () => {
  await replayedSignaturesInAFixedWorld();
}, 600_000);
