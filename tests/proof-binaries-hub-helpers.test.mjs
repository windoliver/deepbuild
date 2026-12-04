import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { selectBinaries } from '../scripts/proof-binaries.mjs';

const CRATES = ['deep-hook', 'deep-show', 'deep-js-list', 'deep-evidence'];

test('a test that starts the hub gets deep-evidence, which its hub hashes a run\'s output through (#1520)', (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-1520-helpers-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const files = {
    'Cargo.toml': `[workspace]\nmembers = [${CRATES.map((name) => `"crates/${name}"`).join(', ')}]\nresolver = "2"\n`,
    'tests/acceptance/1/hub.test.mjs': "import { spawnSync } from 'node:child_process';\nimport test from 'node:test';\ntest('hub', () => spawnSync(process.execPath, ['packages/cli/dist/main.js', 'hub', 'run']));\n",
  };
  for (const name of CRATES) Object.assign(files, { [`crates/${name}/Cargo.toml`]: `[package]\nname = "${name}"\nversion = "0.0.0"\nedition = "2021"\n`, [`crates/${name}/src/main.rs`]: 'fn main() {}\n' });
  for (const [path, bytes] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), bytes);
  }
  assert.deepEqual(selectBinaries(dir, ['tests/acceptance/1/hub.test.mjs']).target.sort(), ['deep-evidence', 'deep-hook', 'deep-show']);
});
