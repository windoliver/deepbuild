import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargoResults, checks, crates } from '../../../scripts/lanes.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const ISSUE = 1121;
const CRITERION = '`cargo test` on the Spark has no FAIL or BLOCKED';
const criterionId = (issue, text) => `#${issue}.${createHash('sha256').update(text.trim().replace(/\s+/g, ' ')).digest('hex').slice(0, 8)}`;
const HOUR = 3600 * 1000;

const unitLaneCargoTests = () => checks.find((lane) => lane.name === 'unit').commands.filter(([command, verb]) => command === 'cargo' && verb === 'test');

function runUnderLease(args) {
  const folder = mkdtempSync(join(tmpdir(), 'dt1121-cargo-'));
  const log = join(folder, 'cargo.log');
  const descriptor = openSync(log, 'w', 0o600);
  try {
    const run = spawnSync(join(root, 'scripts/lease'), args, { cwd: root, stdio: ['ignore', descriptor, descriptor], timeout: 3 * HOUR });
    closeSync(descriptor);
    return { output: readFileSync(log, 'utf8'), status: run.status, error: run.error };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

test(`${criterionId(ISSUE, CRITERION)} the unit lane's cargo test on Linux aarch64 reads no FAIL, BLOCKED or INVALID test and passes some`, { timeout: 7 * HOUR }, () => {
  if (process.platform !== 'linux' || process.arch !== 'arm64') throw Error(`INCONCLUSIVE: this reads cargo test on the Spark, Linux aarch64, and this machine is ${process.platform} ${process.arch}`);
  const workspace = crates(root);
  const commands = unitLaneCargoTests();
  assert.ok(commands.length > 0, 'the unit lane names its cargo test commands');
  const unproven = [], passed = [];
  for (const command of commands) {
    const run = runUnderLease(command);
    assert.equal(run.error, undefined, `${command.join(' ')} ran to its end: ${run.error?.message}`);
    const results = cargoResults(run.output, run.status, workspace);
    if (results.noGrant) throw Error(`INCONCLUSIVE: ${command.join(' ')} had no build grant: ${results.noGrant}`);
    unproven.push(...results.failures.filter(({ state }) => state !== 'INCONCLUSIVE'));
    passed.push(...results.passed);
  }
  assert.deepEqual(unproven.map(({ id, state, message }) => `${state} ${id}: ${message}`), []);
  assert.ok(passed.length > 0, 'cargo test passed at least one test');
});
