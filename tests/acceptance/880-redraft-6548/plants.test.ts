import { afterEach, expect, test } from 'vitest';
import { cleanup } from '../880/helpers.ts';
import { replayedSignaturesInAFixedWorld } from './scenario.ts';

afterEach(cleanup, 60_000);

test('#880.64e218e8 fails, naming the ask, on a hub that accepts any signature by the stored key whatever it covers', async () => {
  await expect(replayedSignaturesInAFixedWorld('signature-covers-anything')).rejects.toThrow(/ask ask:[0-9A-Za-z]+ \(answered with the valid signature captured for the earlier ask ask:[0-9A-Za-z]+\) counted/);
}, 600_000);
