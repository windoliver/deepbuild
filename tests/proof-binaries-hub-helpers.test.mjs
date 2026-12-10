import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { selectBinaries } from '../scripts/proof-binaries.mjs';

const CRATES = ['deep-hook', 'deep-show', 'deep-js-list', 'deep-evidence'];

const HUB = "import { spawnSync } from 'node:child_process';\nimport test from 'node:test';\n";

function workspace(t, tests) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-1520-helpers-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const files = { 'Cargo.toml': `[workspace]\nmembers = [${CRATES.map((name) => `"crates/${name}"`).join(', ')}]\nresolver = "2"\n`, ...tests };
  for (const name of CRATES) Object.assign(files, { [`crates/${name}/Cargo.toml`]: `[package]\nname = "${name}"\nversion = "0.0.0"\nedition = "2021"\n`, [`crates/${name}/src/main.rs`]: 'fn main() {}\n' });
  for (const [path, bytes] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), bytes);
  }
  return dir;
}

test('a test that starts the hub gets deep-evidence, which its hub hashes a run\'s output through (#1520)', (t) => {
  const dir = workspace(t, { 'tests/acceptance/1/hub.test.mjs': `${HUB}test('hub', () => spawnSync(process.execPath, ['packages/cli/dist/main.js', 'hub', 'run']));\n` });
  assert.deepEqual(selectBinaries(dir, ['tests/acceptance/1/hub.test.mjs']).target.sort(), ['deep-evidence', 'deep-hook', 'deep-show']);
});

test('a hub test whose check runs node --test gets deep-js-list, which the hub lists that command\'s tests through (#1520)', (t) => {
  const dir = workspace(t, {
    'tests/acceptance/1/spec.mjs': "export const SPEC = 'checks:\\n  unit: { type: command, run: \"node --test tests/unit.test.js\" }\\n';\n",
    'tests/acceptance/1/hub.test.mjs': `${HUB}import { SPEC } from './spec.mjs';\ntest('hub', () => spawnSync(process.execPath, ['packages/cli/dist/main.js', 'hub', 'run', SPEC]));\n`,
  });
  assert.deepEqual(selectBinaries(dir, ['tests/acceptance/1/hub.test.mjs']).target.sort(), ['deep-evidence', 'deep-hook', 'deep-js-list', 'deep-show']);
});
