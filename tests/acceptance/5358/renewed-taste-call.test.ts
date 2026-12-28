import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const REPO = fileURLToPath(new URL('../../..', import.meta.url));
const TIMEOUT = 3_600_000;

const runRedraftTasteSuite = () =>
  spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', '--root', 'tests/acceptance/969-redraft-ac7a', `--testTimeout=${TIMEOUT}`], {
    cwd: REPO,
    env: { ...process.env, NO_COLOR: '1' },
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    timeout: TIMEOUT,
  });

it('#5358.8a9af0dc 969-redraft-ac7a/taste.test.ts, run unchanged on main after #5352, passes its one test on a taste call recorded on the hashes of the frames it draws', () => {
  const result = runRedraftTasteSuite();
  const output = `${result.stdout}\n${result.stderr}`;
  expect(output).not.toContain('INCONCLUSIVE');
  expect(output).toMatch(/Tests\s+1 passed \(1\)/);
  expect(result.status, output).toBe(0);
}, TIMEOUT + 60_000);
