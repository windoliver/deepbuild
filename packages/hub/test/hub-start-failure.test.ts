import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { withHub } from './hub.js';

it('a hub that exits before it is ready fails its test with its exit code and its own reason', async () => {
  await withHub(async (root, _home, hub) => {
    const restart = hub.restart({}, () => writeFileSync(join(root, 'restore.pending'), 'snapshot-6544\n'));
    await expect(restart).rejects.toThrow("the hub exited before it was ready (1): deep hub: a restore didn't finish: run deep restore snapshot-6544 again, then start the hub");
  });
}, 60_000);
