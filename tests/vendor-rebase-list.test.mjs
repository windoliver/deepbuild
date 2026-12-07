import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const script = fileURLToPath(new URL('../scripts/vendor-rebase.mjs', import.meta.url));

const fixture = {
  'crates/fixture/Cargo.toml': '[package]\nname = "fixture"\nversion = "0.1.0"\nedition = "2021"\n\n[workspace]\n\n[[test]]\nname = "runs_anyway"\npath = "tests/runs_anyway.rs"\nharness = false\n',
  'crates/fixture/Cargo.lock': 'version = 3\n\n[[package]]\nname = "fixture"\nversion = "0.1.0"\n',
  'crates/fixture/src/lib.rs': 'mod inner;\n',
  'crates/fixture/src/inner.rs': '#[cfg(test)]\nmod tests {\n    #[test]\n    fn inner_case() {}\n}\n',
  'crates/fixture/tests/listed.rs': '#[test]\nfn listed_case() {}\n',
  'crates/fixture/tests/runs_anyway.rs': 'fn main() {\n    println!("ran its cases under --list");\n    std::process::exit(1);\n}\n',
};

function checkRows(tests) {
  const dir = mkdtempSync(join(tmpdir(), 'vendor-rebase-list-'));
  try {
    const rows = tests.map((cell, at) => `| Fixture behavior ${at} | #${at + 1} | \`vendor/none.rs\` | \`${cell}\` | 0 | none: a fixture |`);
    const files = { ...fixture, 'vendor/gpui-pre-apple/upstream/README.md': ['## Carried patches', '', '| Behavior | Issue | Files | Test | Budget | Removal |', '|---|---|---|---|---|---|', ...rows, ''].join('\n') };
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), text);
    }
    const run = spawnSync(process.execPath, [script, 'check'], { cwd: dir, encoding: 'utf8', timeout: 900_000, env: { ...process.env, CARGO_TARGET_DIR: join(dir, 'target') } });
    return run.stdout.split('\n').filter((line) => line.startsWith('FAIL ') && line.includes(': the test '));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('a row\'s Rust test is listed even when another target of its crate runs its cases under --list and exits 1', { timeout: 900_000 }, () => {
  assert.deepEqual(checkRows(['crates/fixture/tests/listed.rs › listed_case', 'crates/fixture/src/inner.rs › inner::tests::inner_case']), []);
});

test('a row naming a Rust test its target does not have still fails as not in its suite\'s list', { timeout: 900_000 }, () => {
  const fails = checkRows(['crates/fixture/tests/listed.rs › no_such_case', 'crates/fixture/src/inner.rs › listed_case']);
  assert.equal(fails.length, 2, fails.join('\n'));
  for (const line of fails) assert.match(line, /isn't in its suite's list$/);
});
