import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ID = '#1414.24c23916';
const root = fileURLToPath(new URL('../../../', import.meta.url));
const LINT = 'scripts/bounded-wait-lint.mjs';
const PLANTED = 'crates/deep-planted-1414/src/settle.rs';
const IN_TESTS = 'crates/deep-planted-1414/tests/settle.rs';
const POLL = 'pub fn settle(device: &wgpu::Device) {\n    let _ = device.poll(wgpu::PollType::wait_indefinitely());\n}\n';

const lint = (args) => spawnSync(process.execPath, [LINT, ...args], { cwd: root, encoding: 'utf8', timeout: 600_000 });
const said = (run) => `exit ${run.status}${run.signal ? ` (${run.signal})` : ''}\n${run.stdout}${run.stderr}`;

function checkoutWith(path) {
  const dir = mkdtempSync(join(tmpdir(), 'deep-1414-lint-'));
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), POLL);
  return dir;
}

test(`${ID} the lint lane runs the bounded-wait lint`, async () => {
  const { checks } = await import(new URL('../../../scripts/lanes.mjs', import.meta.url).href);
  const lane = checks.find((check) => check.name === 'lint');
  assert.ok(lane, `${ID}: scripts/lanes.mjs has a lint lane`);
  assert.ok(lane.commands.some((command) => command.includes(LINT)), `${ID}: the lint lane runs ${LINT}; it runs ${lane.commands.map((command) => command.slice(1).join(' ')).join(', ')}`);
});

test(`${ID} a planted wait_indefinitely poll outside tests fails the bounded-wait lint, naming the file`, () => {
  const dir = checkoutWith(PLANTED);
  try {
    const run = lint(['--root', dir]);
    const named = run.stdout.split('\n').filter((line) => line.startsWith('FAIL') && line.includes(PLANTED));
    assert.equal(run.status, 1, `${ID}: a wait_indefinitely poll in ${PLANTED} fails the lint: ${said(run)}`);
    assert.ok(named.length > 0, `${ID}: a FAIL line names ${PLANTED}: ${said(run)}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test(`${ID} the same poll in a crate's tests folder passes the bounded-wait lint`, () => {
  const dir = checkoutWith(IN_TESTS);
  try {
    const run = lint(['--root', dir]);
    assert.equal(run.status, 0, `${ID}: a wait_indefinitely poll in ${IN_TESTS} is a test's and passes: ${said(run)}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test(`${ID} every crate of this checkout passes the bounded-wait lint`, () => {
  const run = lint([]);
  assert.equal(run.status, 0, `${ID}: every wait_indefinitely poll outside tests goes through the one bounded wait: ${said(run)}`);
});
