// #2817 regression: a test reaches this checkout's hub through a helper's re-export, a path in pieces or a template, and
// a type-only import reaches none. binaryNames, for runs in the checkout itself, never asks cargo for the hub's sake.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { binaryNames, selectBinaries } from '../scripts/proof-binaries.mjs';

function repo(t, files, cargo = '[workspace]\nmembers = ["crates/deep-hook", "crates/deep-show"]\nresolver = "2"\n') {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-2817-select-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const crate = (name) => ({ [`crates/${name}/Cargo.toml`]: `[package]\nname = "${name}"\nversion = "0.0.0"\nedition = "2021"\n`, [`crates/${name}/src/main.rs`]: 'fn main() {}\n' });
  for (const [path, bytes] of Object.entries({ 'Cargo.toml': cargo, ...crate('deep-hook'), ...crate('deep-show'), ...files })) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), bytes);
  }
  return dir;
}
const start = "import { spawnSync } from 'node:child_process';\nimport test from 'node:test';\n";

test('a test reaching the CLI through a helper\'s re-export gets the hub\'s binaries', (t) => {
  const dir = repo(t, {
    'tests/acceptance/1/helpers.mjs': "export const CLI = 'packages/cli/dist/main.js';\n",
    'tests/acceptance/2/helpers.mjs': "export { CLI } from '../1/helpers.mjs';\n",
    'tests/acceptance/2/hub.test.mjs': `${start}import { CLI } from './helpers.mjs';\ntest('hub', () => spawnSync(process.execPath, [CLI, 'hub', 'run']));\n`,
  });
  assert.deepEqual(selectBinaries(dir, ['tests/acceptance/2/hub.test.mjs']).target, ['deep-hook', 'deep-show']);
});

test('a CLI path joined from pieces, or in a template, gets the hub\'s binaries', (t) => {
  const dir = repo(t, {
    'tests/acceptance/3/joined.test.mjs': `${start}import { join } from 'node:path';\nconst CLI = join(process.cwd(), 'packages', 'cli', 'dist', 'main.js');\ntest('hub', () => spawnSync(process.execPath, [CLI, 'hub', 'run']));\n`,
    'tests/acceptance/4/template.test.mjs': `${start}const root = process.cwd();\ntest('hub', () => spawnSync(process.execPath, [\`\${root}/packages/cli/dist/main.js\`, 'hub', 'run']));\n`,
  });
  for (const file of ['tests/acceptance/3/joined.test.mjs', 'tests/acceptance/4/template.test.mjs']) assert.deepEqual(selectBinaries(dir, [file]).target, ['deep-hook', 'deep-show'], file);
});

test('a type-only import of the hub reaches no hub', (t) => {
  const dir = repo(t, { 'tests/acceptance/5/types.test.ts': "import type { Core } from '../../../packages/hub/src/core.js';\nimport { test } from 'vitest';\ntest('types', () => { const core: Core | null = null; void core; });\n" });
  assert.deepEqual(selectBinaries(dir, ['tests/acceptance/5/types.test.ts']).target, []);
});

test('binaryNames never runs cargo for a selection that only reaches the hub', (t) => {
  const dir = repo(t, { 'tests/acceptance/6/hub.test.mjs': `${start}test('hub', () => spawnSync(process.execPath, ['packages/cli/dist/main.js', 'hub', 'run']));\n` }, 'not a manifest [\n');
  assert.deepEqual(binaryNames(dir, ['tests/acceptance/6/hub.test.mjs']), []);
});

test('a test starting the hub with one command string gets the hub\'s binaries, and a longer package name gets none', (t) => {
  const exec = "import { execSync } from 'node:child_process';\nimport test from 'node:test';\n";
  const dir = repo(t, {
    'tests/acceptance/7/hub.test.mjs': `${exec}test('hub', () => execSync('node packages/cli/dist/main.js hub run'));\n`,
    'tests/acceptance/8/scoped.test.mjs': `${exec}test('hub', () => execSync('npx @deepbuild/cli hub run'));\n`,
    'tests/acceptance/9/other.test.mjs': `${exec}test('other', () => execSync('node mypackages/cli/main.js && node packages/client/main.js'));\n`,
  });
  for (const file of ['tests/acceptance/7/hub.test.mjs', 'tests/acceptance/8/scoped.test.mjs']) assert.deepEqual(selectBinaries(dir, [file]).target, ['deep-hook', 'deep-show'], file);
  assert.deepEqual(selectBinaries(dir, ['tests/acceptance/9/other.test.mjs']).target, []);
});

test('a test inside the hub\'s package gets the hub\'s binaries, and a path ending a sentence names the hub', (t) => {
  const dir = repo(t, {
    'packages/hub/test/core.test.ts': "import { test } from 'vitest';\nimport { start } from '../src/core.js';\ntest('core', () => start());\n",
    'packages/hub/src/core.ts': 'export const start = () => 0;\n',
    'tests/acceptance/10/sentence.test.mjs': `${start}// Starts packages/hub.\ntest('hub', () => spawnSync('sh', ['-c', 'see packages/hub.']));\n`,
  });
  for (const file of ['packages/hub/test/core.test.ts', 'tests/acceptance/10/sentence.test.mjs']) assert.deepEqual(selectBinaries(dir, [file]).target, ['deep-hook', 'deep-show'], file);
});

test('a test inside checks-command\'s package, or one naming it, gets deep-js-list and is in hub; one starting only the hub gets none', (t) => {
  const cargo = '[workspace]\nmembers = ["crates/deep-hook", "crates/deep-show", "crates/deep-js-list"]\nresolver = "2"\n';
  const dir = repo(t, {
    'crates/deep-js-list/Cargo.toml': '[package]\nname = "deep-js-list"\nversion = "0.0.0"\nedition = "2021"\n',
    'crates/deep-js-list/src/main.rs': 'fn main() {}\n',
    'packages/checks-command/test/list.test.ts': "import { test } from 'vitest';\nimport { listSource } from '../src/listing.js';\ntest('list', () => listSource('', 'a.test.ts', ' > '));\n",
    'packages/checks-command/src/listing.ts': 'export const listSource = (..._: unknown[]) => [];\n',
    'tests/acceptance/11/run.test.ts': "import { test } from 'vitest';\nimport { runCommandCheck } from '@deepbuild/checks-command';\ntest('run', () => runCommandCheck());\n",
    'tests/acceptance/12/hub.test.mjs': `${start}test('hub', () => spawnSync(process.execPath, ['packages/cli/dist/main.js', 'hub', 'run']));\n`,
  }, cargo);
  for (const file of ['packages/checks-command/test/list.test.ts', 'tests/acceptance/11/run.test.ts']) {
    const selected = selectBinaries(dir, [file]);
    assert.deepEqual([selected.target, selected.hub], [['deep-js-list'], [file]], file);
  }
  assert.deepEqual(selectBinaries(dir, ['tests/acceptance/12/hub.test.mjs']).target, ['deep-hook', 'deep-show']);
});

test('a test inside the evidence store\'s package, or one naming it, gets deep-evidence and is in hub; one naming it and checks-command gets both helpers', (t) => {
  const crate = (name) => ({ [`crates/${name}/Cargo.toml`]: `[package]\nname = "${name}"\nversion = "0.0.0"\nedition = "2021"\n`, [`crates/${name}/src/main.rs`]: 'fn main() {}\n' });
  const dir = repo(t, {
    ...crate('deep-js-list'), ...crate('deep-evidence'),
    'packages/evidence/test/parts.test.ts': "import { test } from 'vitest';\nimport { openEvidenceStore } from '../src/index.js';\ntest('opens', () => openEvidenceStore({ root: '' }));\n",
    'packages/evidence/src/index.ts': 'export const openEvidenceStore = (..._: unknown[]) => ({});\n',
    'tests/acceptance/13/both.test.ts': "import { test } from 'vitest';\nimport { openEvidenceStore } from '@deepbuild/evidence';\nimport { runCommandCheck } from '@deepbuild/checks-command';\ntest('both', () => [openEvidenceStore(), runCommandCheck()]);\n",
  }, '[workspace]\nmembers = ["crates/deep-hook", "crates/deep-show", "crates/deep-js-list", "crates/deep-evidence"]\nresolver = "2"\n');
  const selected = selectBinaries(dir, ['packages/evidence/test/parts.test.ts']);
  assert.deepEqual([selected.target, selected.hub], [['deep-evidence'], ['packages/evidence/test/parts.test.ts']]);
  assert.deepEqual(selectBinaries(dir, ['tests/acceptance/13/both.test.ts']).target, ['deep-js-list', 'deep-evidence']);
});

test('a test laying out the installed tree gets the binaries that tree copies from the checkout', (t) => {
  const crate = (name) => ({ [`crates/${name}/Cargo.toml`]: `[package]\nname = "${name}"\nversion = "0.0.0"\nedition = "2021"\n`, [`crates/${name}/src/main.rs`]: 'fn main() {}\n' });
  const dir = repo(t, {
    'tests/acceptance/12/installed.test.mjs': `${start}test('installs', () => spawnSync(process.execPath, [join(REPO, 'scripts', 'install-prefix.mjs'), '--prefix', 'p']));\n`,
    'tests/acceptance/13/other.test.mjs': `${start}test('prefixes', () => spawnSync(process.execPath, ['scripts/my-install-prefix.mjs']));\n`,
    ...crate('deep-js-list'), ...crate('deep-evidence'),
  }, '[workspace]\nmembers = ["crates/deep-hook", "crates/deep-show", "crates/deep-js-list", "crates/deep-evidence"]\nresolver = "2"\n');
  assert.deepEqual(selectBinaries(dir, ['tests/acceptance/12/installed.test.mjs']).target, ['deep-hook', 'deep-show', 'deep-js-list', 'deep-evidence']);
  assert.deepEqual(selectBinaries(dir, ['tests/acceptance/13/other.test.mjs']).target, []);
});

test('suites named by a template over a list of names, as #1891 AC4 runs the hub\'s, are followed: one reaching checks-command gets deep-js-list', (t) => {
  const crate = (name) => ({ [`crates/${name}/Cargo.toml`]: `[package]\nname = "${name}"\nversion = "0.0.0"\nedition = "2021"\n`, [`crates/${name}/src/main.rs`]: 'fn main() {}\n' });
  const suites = (names) => `${start}const SUITES = [${names.map((n) => `'${n}'`).join(', ')}].map((name) => \`packages/hub/test/\${name}.test.ts\`);\ntest('suites', () => spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', ...SUITES]));\n`;
  const dir = repo(t, {
    ...crate('deep-js-list'),
    'packages/hub/test/late.test.ts': "import { test } from 'vitest';\nimport { runCommandCheck } from '@deepbuild/checks-command';\ntest('late', () => runCommandCheck());\n",
    'packages/hub/test/plain.test.ts': "import { test } from 'vitest';\ntest('plain', () => undefined);\n",
    'tests/acceptance/14/suites.test.mjs': suites(['plain', 'late']),
    'tests/acceptance/15/suites.test.mjs': suites(['plain', 'gone']),
  }, '[workspace]\nmembers = ["crates/deep-hook", "crates/deep-show", "crates/deep-js-list"]\nresolver = "2"\n');
  assert.deepEqual(selectBinaries(dir, ['tests/acceptance/14/suites.test.mjs']).target, ['deep-hook', 'deep-show', 'deep-js-list']);
  assert.deepEqual(selectBinaries(dir, ['tests/acceptance/15/suites.test.mjs']).target, ['deep-hook', 'deep-show']);
});
