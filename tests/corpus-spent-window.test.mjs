import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

function spentWindowFailures(plant) {
  const dir = mkdtempSync(join(tmpdir(), 'corpus-spent-window-'));
  try {
    for (const file of ['scripts/corpus.mjs', 'scripts/corpus-redact.mjs', 'packages/contracts/schemas/mcp.handshake@1.json']) {
      mkdirSync(join(dir, file, '..'), { recursive: true });
      cpSync(join(root, file), join(dir, file));
    }
    cpSync(join(root, 'adapters'), join(dir, 'adapters'), { recursive: true });
    const file = join(dir, 'adapters/claude-code.facts.json');
    const facts = JSON.parse(readFileSync(file, 'utf8'));
    plant(facts.stop.cause);
    writeFileSync(file, JSON.stringify(facts));
    const run = spawnSync(process.execPath, ['scripts/corpus.mjs', 'check'], { cwd: dir, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    assert.ok(run.status === 0 || run.status === 1, `corpus.mjs check exited ${run.status}: ${run.stderr.slice(-2000)}`);
    assert.match(run.stdout, /^(PASS corpus|FAIL corpus: )/m, 'corpus.mjs check reported no verdict');
    return run.stdout.split('\n').filter((line) => /^FAIL corpus: .*spentWindow/.test(line));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("the shipped Claude Code facts pass the spent-window case", () => {
  assert.deepEqual(spentWindowFailures(() => undefined), []);
});

test('Claude Code facts with no spentWindow entry fail the check, naming it', () => {
  const failures = spentWindowFailures((cause) => { delete cause.spentWindow; });
  assert.equal(failures.length, 1, failures.join('\n'));
  assert.match(failures[0], /no stop\.cause\.spentWindow/);
});

test('a spentWindow entry without its share fails the check, naming the field', () => {
  const failures = spentWindowFailures((cause) => { delete cause.spentWindow.share; });
  assert.equal(failures.length, 1, failures.join('\n'));
  assert.match(failures[0], /lacks stop\.cause\.spentWindow\.share/);
});

test('a spentWindow entry that reads the windows at an error its payload does not map to rate_limited fails the check, naming the error', () => {
  const failures = spentWindowFailures((cause) => { cause.spentWindow.errors = ['rate_limit', 'server_error']; });
  assert.equal(failures.length, 1, failures.join('\n'));
  assert.match(failures[0], /at server_error, which the stop's payload maps to timed_out, not rate_limited/);
});

test('a spentWindow entry that names no error fails the check', () => {
  const failures = spentWindowFailures((cause) => { cause.spentWindow.errors = []; });
  assert.equal(failures.length, 1, failures.join('\n'));
  assert.match(failures[0], /names no error that reads the account's windows/);
});

test('a share outside a whole percent from 1 to 100 fails the check, naming the share', () => {
  for (const share of [0, 101, 95.5]) {
    const failures = spentWindowFailures((cause) => { cause.spentWindow.share = share; });
    assert.equal(failures.length, 1, `share ${share}: ${failures.join('\n')}`);
    assert.match(failures[0], new RegExp(`share \\(claude-code\\.facts\\.json\\) is ${String(share).replace('.', '\\.')}, not a whole percent`));
  }
});
