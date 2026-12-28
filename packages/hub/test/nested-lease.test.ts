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

const AGAIN = `import { spawnSync } from 'node:child_process';
const [shim] = process.argv.slice(2);
const leased = (code, env = process.env) => spawnSync(shim, ['lease', 'gpu:exclusive', '--', process.execPath, '-e', code], { stdio: 'inherit', timeout: 20_000, env }).status;
const failed = leased('process.exit(3)');
const killed = leased("process.kill(process.pid, 'SIGKILL')");
const other = leased('', { ...process.env, DEEP_LEASED: '' });
console.log(JSON.stringify({ failed, killed, other }));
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

  it('one naming a kind its outer lease already holds runs at once under it and keeps its exit', async () => {
    await withHub(async (_root, home) => {
      const shim = deepOnDisk(home);
      const r = await deep(home, home, ['lease', 'gpu:exclusive', '--', shim, 'lease', 'gpu:exclusive', '--', process.execPath, '-e', 'process.exit(5)']);
      expect(r.code, r.stderr).toBe(5);
    });
  }, 60_000);

  it("gives its kind back when its command fails or is killed, while its outer lease's command runs on", async () => {
    await withHub(async (_root, home) => {
      const shim = deepOnDisk(home);
      writeFileSync(join(home, 'again.mjs'), AGAIN);
      const r = await deep(home, home, ['lease', '--', process.execPath, join(home, 'again.mjs'), shim]);
      expect(r.code, r.stderr).toBe(0);
      expect(JSON.parse(r.stdout), r.stderr).toEqual({ failed: 3, killed: 137, other: 0 });
    });
  }, 90_000);

  it('one naming a kind is refused with the reason and the outer lease to name it on, and its command never runs', async () => {
    await withHub(async (_root, home) => {
      const shim = deepOnDisk(home);
      const ran = join(home, 'ran');
      const r = await deep(home, home, ['lease', '--', shim, 'lease', 'gpu:exclusive', '--', process.execPath, '-e', `require('node:fs').writeFileSync(${JSON.stringify(ran)}, '')`]);
      expect(r.code, r.stderr).not.toBe(0);
      expect(r.stderr).toMatch(/^deep lease: .* runs inside another deep lease, which holds its leases; a nested deep lease can't take gpu:exclusive: name it on the outer one, as in `deep lease gpu:exclusive -- <command>`$/m);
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
