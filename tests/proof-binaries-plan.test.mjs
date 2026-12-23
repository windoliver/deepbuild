// #2820: a test's own `cargo build --bin <variable>` is built before the test grant once for each workspace binary the
// test's source names by its own name (docs/parallel-proof.md, section 5), never for every binary of a package whose
// name the source writes, which would build, and could BLOCK on, binaries the test never runs.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { binaryPlan } from '../scripts/proof-binaries.mjs';
import { scratch } from './scratch.mjs';

test('a --bin whose name is a variable is filled with the binaries the test names, not every binary of the package it names', (t) => {
  const dir = scratch(t, 'deep-plan-', {
    'Cargo.toml': '[workspace]\nmembers = ["tool"]\nresolver = "2"\n',
    'tool/Cargo.toml': '[package]\nname = "tool"\nversion = "0.1.0"\nedition = "2021"\npublish = false\n\n[[bin]]\nname = "alpha"\npath = "src/alpha.rs"\n\n[[bin]]\nname = "beta"\npath = "src/beta.rs"\n',
    'tool/src/alpha.rs': 'fn main() {}\n',
    'tool/src/beta.rs': 'fn main() {}\n',
    'tests/uses-alpha.test.mjs': `import { spawnSync } from 'node:child_process';
const bin = 'alpha';
spawnSync('cargo', ['build', '--locked', '-p', 'tool', '--bin', bin], { encoding: 'utf8' });
`,
  });
  const { builds } = binaryPlan(dir, ['tests/uses-alpha.test.mjs']);
  assert.deepEqual(builds.map(({ args }) => args), [['--locked', '-p', 'tool', '--bin', 'alpha']]);
});

test('a test that starts the hub has the hub binaries its checkout lacks built in place, and none it already has', (t) => {
  const dir = scratch(t, 'deep-plan-hub-', {
    'Cargo.toml': '[workspace]\nmembers = ["hook", "show"]\nresolver = "2"\n',
    'hook/Cargo.toml': '[package]\nname = "deep-hook"\nversion = "0.1.0"\nedition = "2021"\npublish = false\n\n[[bin]]\nname = "deep-hook"\npath = "src/main.rs"\n',
    'hook/src/main.rs': 'fn main() {}\n',
    'show/Cargo.toml': '[package]\nname = "deep-show"\nversion = "0.1.0"\nedition = "2021"\npublish = false\n\n[[bin]]\nname = "deep-show"\npath = "src/main.rs"\n',
    'show/src/main.rs': 'fn main() {}\n',
    'tests/starts-hub.test.mjs': `import { spawn } from 'node:child_process';
spawn('node', ['packages/cli/dist/main.js', 'hub', 'run']);
`,
  });
  const planned = () => binaryPlan(dir, ['tests/starts-hub.test.mjs']).builds.map(({ args, outputs }) => ({ args, outputs }));
  assert.deepEqual(planned(), [
    { args: ['--locked', '--bin', 'deep-hook'], outputs: [join('debug', 'deep-hook')] },
    { args: ['--locked', '--bin', 'deep-show'], outputs: [join('debug', 'deep-show')] },
  ]);
  mkdirSync(join(dir, 'target', 'debug'), { recursive: true });
  writeFileSync(join(dir, 'target', 'debug', 'deep-hook'), '');
  assert.deepEqual(planned(), [{ args: ['--locked', '--bin', 'deep-show'], outputs: [join('debug', 'deep-show')] }]);
  assert.deepEqual(binaryPlan(dir, []).builds, []);
});
