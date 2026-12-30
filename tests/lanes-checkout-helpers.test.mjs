import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { cargoRepo, dump, run, sandbox, write } from './acceptance/1123/helpers.mjs';

test('a lane builds the deep-evidence a package\'s tests read through ../src from a cold checkout\'s target/ before it runs them, as the main watch\'s first run of a tree needs (#6034)', (t) => {
  const box = sandbox(t);
  cargoRepo(box);
  write(box.repo, 'Cargo.toml', '[workspace]\nmembers = ["crates/deep-hook", "crates/deep-evidence"]\nresolver = "2"\n');
  write(box.repo, 'crates/deep-evidence/Cargo.toml', '[package]\nname = "deep-evidence"\nversion = "0.0.0"\nedition = "2021"\n');
  write(box.repo, 'crates/deep-evidence/src/main.rs', 'fn main() { println!("scrubbed"); }\n');
  assert.equal(run(box, 'cargo', ['generate-lockfile', '--offline']).status, 0);
  write(box.repo, 'packages/evidence/src/scrub.mjs', "import { spawnSync } from 'node:child_process';\nimport { fileURLToPath } from 'node:url';\nexport const scrub = () => spawnSync(fileURLToPath(new URL('../../../target/debug/deep-evidence', import.meta.url)), { encoding: 'utf8' }).stdout;\n");
  write(box.repo, 'packages/evidence/test/scrub.test.mjs', "import assert from 'node:assert/strict';\nimport test from 'node:test';\nimport { scrub } from '../src/scrub.mjs';\ntest('scrubs through the helper', () => assert.equal(scrub(), 'scrubbed\\n'));\n");
  write(box.repo, 'driver.mjs', "import { runLanes } from './scripts/lanes.mjs';\nprocess.exitCode = runLanes([{ name: 'evidence', fix: 'none', commands: [[process.execPath, '--test', 'packages/evidence/test/scrub.test.mjs']] }]);\n");
  assert.equal(existsSync(join(box.repo, 'target')), false);
  const result = run(box, process.execPath, ['driver.mjs']);
  assert.equal(result.status, 0, dump(result));
  assert.equal(existsSync(join(box.repo, 'target', 'debug', 'deep-evidence')), true);
});

test('a lane builds the deep-hook a CLI test reads from a checkout\'s target/ the main watch emptied before it runs them, as a fresh home\'s first command sets up through it (#6545)', (t) => {
  const box = sandbox(t);
  cargoRepo(box);
  write(box.repo, 'packages/cli/test/first.test.mjs', "import assert from 'node:assert/strict';\nimport { existsSync } from 'node:fs';\nimport { fileURLToPath } from 'node:url';\nimport test from 'node:test';\ntest('finds the checkout\\'s deep-hook', () => assert.equal(existsSync(fileURLToPath(new URL('../../../target/debug/deep-hook', import.meta.url))), true));\n");
  write(box.repo, 'driver.mjs', "import { runLanes } from './scripts/lanes.mjs';\nprocess.exitCode = runLanes([{ name: 'cli', fix: 'none', commands: [[process.execPath, '--test', 'packages/cli/test/first.test.mjs']] }]);\n");
  assert.equal(existsSync(join(box.repo, 'target')), false);
  const result = run(box, process.execPath, ['driver.mjs']);
  assert.equal(result.status, 0, dump(result));
  assert.equal(existsSync(join(box.repo, 'target', 'debug', 'deep-hook')), true);
});
