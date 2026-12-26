import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const script = fileURLToPath(new URL('../scripts/vendor-rebase.mjs', import.meta.url));
const ROW = 'crates/fixture/tests/listed.rs › listed_case';
const CARGO = `#!/bin/sh
case "$1" in
  metadata) if [ -n "$STUB_METADATA_FAILS" ]; then echo 'error: failed to load manifest for workspace member' >&2; exit 101; fi; cat "$STUB_METADATA" ;;
  test) echo '   Compiling fixture v0.1.0' >&2; echo 'error: could not compile \`fixture\` (test "listed") due to 1 previous error' >&2; exit 101 ;;
  *) exit 0 ;;
esac
`;

function unlisted(env) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'vendor-rebase-no-list-')));
  try {
    const files = {
      'Cargo.toml': '[workspace]\nmembers = ["crates/fixture"]\n',
      'crates/fixture/Cargo.toml': '[package]\nname = "fixture"\nversion = "0.1.0"\nedition = "2021"\n',
      'crates/fixture/src/lib.rs': '',
      'crates/fixture/tests/listed.rs': '#[test]\nfn listed_case() {}\n',
      'vendor/README.md': ['## Carried patches', '', '| Behavior | Issue | Files | Test | Budget | Removal |', '|---|---|---|---|---|---|', `| Fixture behavior | #1 | \`vendor/none.rs\` | \`${ROW}\` | 0 | none: a fixture |`, ''].join('\n'),
      'bin/cargo': CARGO,
      'metadata.json': JSON.stringify({ packages: [{ name: 'fixture', targets: [{ name: 'listed', kind: ['test'], src_path: join(dir, 'crates/fixture/tests/listed.rs') }] }] }),
    };
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), text);
    }
    chmodSync(join(dir, 'bin/cargo'), 0o755);
    const run = spawnSync(process.execPath, [script, 'check'], { cwd: dir, encoding: 'utf8', timeout: 120_000, env: { ...process.env, PATH: [join(dir, 'bin'), process.env.PATH].join(delimiter), STUB_METADATA: join(dir, 'metadata.json'), ...env } });
    return run.stdout.split('\n').filter((line) => line.includes("can't be checked"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('a Rust suite whose listing cargo fails to build names cargo\'s exit and its last error line', () => {
  const [line, ...more] = unlisted({});
  assert.equal(more.length, 0, more.join('\n'));
  assert.match(line ?? '', /its suite gave no list: cargo test exited 101: error: could not compile `fixture` \(test "listed"\) due to 1 previous error$/);
});

test('a Rust suite whose crate cargo metadata can\'t read names that exit and its error line', () => {
  const [line, ...more] = unlisted({ STUB_METADATA_FAILS: '1' });
  assert.equal(more.length, 0, more.join('\n'));
  assert.match(line ?? '', /its suite gave no list: cargo metadata exited 101: error: failed to load manifest for workspace member$/);
});
