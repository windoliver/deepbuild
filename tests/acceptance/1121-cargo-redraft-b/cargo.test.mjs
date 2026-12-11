import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargoResults, checks, crates } from '../../../scripts/lanes.mjs';

const ISSUE = 1121;
const CRITERION = '`cargo test` on the Spark has no FAIL or BLOCKED';
const criterionId = (issue, text) => `#${issue}.${createHash('sha256').update(text.trim().replace(/\s+/g, ' ')).digest('hex').slice(0, 8)}`;
const root = fileURLToPath(new URL('../../../', import.meta.url));

const unitLaneCargoTests = () => checks.find((lane) => lane.name === 'unit').commands.filter(([command, verb]) => command === 'cargo' && verb === 'test');

function runLeased(command) {
  const folder = mkdtempSync(join(tmpdir(), 'deep-1121-cargo-'));
  const log = join(folder, 'output.log');
  const descriptor = openSync(log, 'w', 0o600);
  try {
    const ran = spawnSync(join(root, 'scripts/lease'), command, { cwd: root, stdio: ['ignore', descriptor, descriptor], timeout: 4 * 60 * 60 * 1000 });
    return { output: readFileSync(log, 'utf8'), status: ran.status, error: ran.error };
  } finally {
    closeSync(descriptor);
    rmSync(folder, { recursive: true, force: true });
  }
}

test(`${criterionId(ISSUE, CRITERION)} the unit lane's cargo test on Linux aarch64 reports no FAIL, BLOCKED or INVALID test`, () => {
  if (process.platform !== 'linux' || process.arch !== 'arm64') throw Error(`INCONCLUSIVE: the Spark's cargo test runs on Linux aarch64, and this machine is ${process.platform} ${process.arch}`);
  const workspace = crates(root);
  const commands = unitLaneCargoTests();
  assert.ok(commands.length > 0, 'the unit lane names a cargo test command');
  for (const command of commands) {
    const { output, status, error } = runLeased(command);
    assert.equal(error, undefined, `${command.join(' ')} started and ended: ${error?.message}`);
    const read = cargoResults(output, status, workspace);
    if (read.noGrant) throw Error(`INCONCLUSIVE: ${command.join(' ')} got no build grant: ${read.noGrant}`);
    const unproven = read.failures.filter(({ state }) => ['FAIL', 'BLOCKED', 'INVALID'].includes(state)).map(({ id, state, message }) => `${state} ${id}: ${message}`);
    assert.deepEqual(unproven, [], `${command.join(' ')} has no FAIL, BLOCKED or INVALID test`);
    assert.ok(read.passed.length > 0, `${command.join(' ')} ran tests that passed, exit ${status}`);
  }
});
