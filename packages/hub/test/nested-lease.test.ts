import { chmodSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { deep, withHub } from './hub.js';

const CLI = fileURLToPath(new URL('../../cli/dist/main.js', import.meta.url));
function deepOnDisk(home: string): string {
  const shim = join(home, 'deep');
  writeFileSync(shim, `#!/bin/sh\nexec "${process.execPath}" "${CLI}" "$@"\n`);
  chmodSync(shim, 0o755);
  return shim;
}

describe("a deep lease naming kinds under another deep lease, as this repo's scripts/lease runs the hub's lease line (#29)", () => {
  it('one naming a kind is refused with the reason and the outer lease to name it on, and its command never runs', async () => {
    await withHub(async (_root, home) => {
      const shim = deepOnDisk(home);
      const ran = join(home, 'ran');
      const r = await deep(home, home, ['lease', '--', shim, 'lease', 'gpu:exclusive', '--', process.execPath, '-e', `require('node:fs').writeFileSync(${JSON.stringify(ran)}, '')`]);
      expect(r.code, r.stderr).not.toBe(0);
      expect(r.stderr).toMatch(/^deep lease: .* runs with DEEP_LEASED set, inside another deep lease or with it inherited; a nested deep lease can't take gpu:exclusive: name it on the outer one, as in `deep lease gpu:exclusive -- <command>`$/m);
      expect(existsSync(ran), 'the refused command never ran').toBe(false);
    });
  }, 60_000);

  it('one naming no kind runs its command at once under the outer lease and keeps its exit', async () => {
    await withHub(async (_root, home) => {
      const shim = deepOnDisk(home);
      const r = await deep(home, home, ['lease', '--', shim, 'lease', '--', process.execPath, '-e', 'process.exit(4)']);
      expect(r.code, r.stderr).toBe(4);
    });
  }, 60_000);
});
