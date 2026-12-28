import { chmodSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { deep, withHub } from './hub.js';

const CLI = fileURLToPath(new URL('../../cli/dist/main.js', import.meta.url));
const HOLD = `import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const [name, other, dir] = process.argv.slice(2);
const at = (file) => join(dir, file);
writeFileSync(at('in-' + name), '');
const end = Date.now() + 10_000;
while (Date.now() < end && !existsSync(at('in-' + other)) && !existsSync(at('done-' + other))) await new Promise((r) => setTimeout(r, 50));
if (existsSync(at('in-' + other))) writeFileSync(at('overlap'), name);
rmSync(at('in-' + name));
writeFileSync(at('done-' + name), '');
`;

function deepOnDisk(home: string): string {
  const shim = join(home, 'deep');
  writeFileSync(shim, `#!/bin/sh\nexec "${process.execPath}" "${CLI}" "$@"\n`);
  chmodSync(shim, 0o755);
  return shim;
}

describe("a deep lease naming kinds under another deep lease, as this repo's scripts/lease runs the hub's lease line (#29)", () => {
  it('two gpu:exclusive readings handed through it never run at once', async () => {
    await withHub(async (_root, home) => {
      const shim = deepOnDisk(home);
      writeFileSync(join(home, 'hold.mjs'), HOLD);
      const reading = (name: string, other: string) => deep(home, home, ['lease', '--', shim, 'lease', 'gpu:exclusive', '--', process.execPath, join(home, 'hold.mjs'), name, other, home]);
      const [a, b] = await Promise.all([reading('a', 'b'), reading('b', 'a')]);
      expect([a.code, b.code], a.stderr + b.stderr).toEqual([0, 0]);
      expect(existsSync(join(home, 'overlap')), 'one reading ran while the other held the exclusive GPU lease').toBe(false);
    });
  }, 60_000);
});
