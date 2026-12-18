import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { cargoRepo, dump, ok, run, sandbox, source, write } from './acceptance/1123/helpers.mjs';

test("a lane builds the helper its package's tests read from the checkout's target/ before they run", (t) => {
  const box = sandbox(t);
  cargoRepo(box);
  write(box.repo, 'Cargo.toml', '[workspace]\nmembers=["crates/deep-hook","crates/deep-evidence"]\nresolver="2"\n');
  write(box.repo, 'crates/deep-evidence/Cargo.toml', '[package]\nname="deep-evidence"\nversion="0.0.0"\nedition="2021"\n');
  write(box.repo, 'crates/deep-evidence/src/main.rs', source('scrubbed'));
  ok(run(box, 'cargo', ['generate-lockfile', '--offline']));
  write(box.repo, 'packages/evidence/src/helper.mjs', "import { join } from 'node:path';\nexport const helperPath = (repo) => join(repo, 'target', 'debug', 'deep-evidence');\n");
  write(box.repo, 'packages/evidence/test/scrub.test.mjs', "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { spawnSync } from 'node:child_process';\nimport { helperPath } from '../src/helper.mjs';\ntest('scrubs through the built helper', () => assert.equal(spawnSync(helperPath(process.cwd()), { encoding: 'utf8' }).stdout?.trim(), 'scrubbed'));\n");
  write(box.repo, 'driver.mjs', "import { runLanes } from './scripts/lanes.mjs';\nprocess.exitCode = runLanes([{ name: 'unit', fix: 'none', commands: [[process.execPath, '--test', 'packages/evidence/test/scrub.test.mjs']] }]);\n");
  const result = run(box, process.execPath, ['driver.mjs']);
  assert.equal(result.status, 0, dump(result));
  assert.match(result.stdout, /PASS unit/);
  assert.ok(existsSync(join(box.repo, 'target/debug/deep-evidence')), dump(result));
});
