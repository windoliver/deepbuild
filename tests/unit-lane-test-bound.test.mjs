import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { aloneCommand, checks } from '../scripts/lanes.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));

test("a test that takes 6 s, past vitest's 5 s default, passes in the unit lane's parallel command", () => {
  const [command, ...args] = checks.find(({ name }) => name === 'unit').commands.find((listed) => listed !== aloneCommand && listed[1]?.endsWith('vitest.mjs'));
  const dir = mkdtempSync(join(tmpdir(), 'unit-lane-bound-'));
  try {
    symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'));
    writeFileSync(join(dir, 'held.test.ts'), "import { expect, it } from 'vitest';\nit('runs 6 s of synchronous work', () => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 6000); expect(1).toBe(1); });\n");
    const ran = spawnSync(command, args, { cwd: dir, encoding: 'utf8', env: { ...process.env, CI: '1' }, timeout: 120_000 });
    const out = `${ran.stdout}${ran.stderr}`;
    assert.doesNotMatch(out, /Test timed out in \d+ms/, out);
    assert.equal(ran.status, 0, out);
    assert.match(out, /1 passed/, out);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
