import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const checkout = fileURLToPath(new URL('../', import.meta.url));
const LISTED = 'crates/fixture/tests/waits.rs';
const SLEEPS = 'use std::thread::sleep;\nuse std::time::Duration;\n#[test]\nfn waits() {\n    sleep(Duration::from_millis(1));\n}\n';

function repo(t, files) {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), 'split-lists-')));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, 'scripts'));
  for (const name of readdirSync(join(checkout, 'scripts'))) if (statSync(join(checkout, 'scripts', name)).isFile()) copyFileSync(join(checkout, 'scripts', name), join(cwd, 'scripts', name));
  symlinkSync(join(checkout, 'node_modules'), join(cwd, 'node_modules'));
  writeFileSync(join(cwd, '.gitignore'), 'node_modules\nscripts/*.mjs\n');
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd, stdio: 'ignore' });
  const put = (more) => {
    for (const [path, content] of Object.entries(more)) {
      if (content === null) rmSync(join(cwd, path));
      else {
        mkdirSync(dirname(join(cwd, path)), { recursive: true });
        writeFileSync(join(cwd, path), typeof content === 'string' ? content : `${JSON.stringify(content)}\n`);
      }
    }
  };
  git('init', '-q');
  put({ [LISTED]: SLEEPS, ...files });
  git('add', '-A');
  git('commit', '-qm', 'base');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  const run = () => spawnSync(process.execPath, ['scripts/wait-ratchet.mjs'], { cwd, encoding: 'utf8' });
  return { put, run };
}

test('the wait ratchet reads a package\'s own list with the central one, and passes a file at its ceiling there', (t) => {
  const { run } = repo(t, { 'scripts/wait-ceilings.json': {}, 'crates/fixture/wait-ceilings.json': { [LISTED]: 1 } });
  const result = run();
  assert.equal(result.status, 0, result.stdout);
  assert.match(result.stdout, /^PASS waits: 1 test files, 1 of them listed/m);
});

test('a file listed in both the central list and its package\'s own is INVALID, naming both lists', (t) => {
  const { run } = repo(t, { 'scripts/wait-ceilings.json': { [LISTED]: 1 }, 'crates/fixture/wait-ceilings.json': { [LISTED]: 1 } });
  const result = run();
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stdout, /^INVALID waits: .*crates\/fixture\/tests\/waits\.rs is listed in both scripts\/wait-ceilings\.json and crates\/fixture\/wait-ceilings\.json/m);
});

test('lists at the merge base that can\'t be read as one are BLOCKED, not read as no merge base', (t) => {
  const { put, run } = repo(t, { 'scripts/wait-ceilings.json': { [LISTED]: 1 }, 'crates/fixture/wait-ceilings.json': { [LISTED]: 1 } });
  put({ 'scripts/wait-ceilings.json': {}, 'crates/fixture/wait-ceilings.json': { [LISTED]: 2 } });
  const result = run();
  assert.equal(result.status, 2, result.stdout);
  assert.match(result.stdout, /^BLOCKED waits: the merge base's lists can't be read as one/m);
});

test('a ceiling raised while moving out of a package\'s list fails against the merge base\'s', (t) => {
  const { put, run } = repo(t, { 'scripts/wait-ceilings.json': {}, 'crates/fixture/wait-ceilings.json': { [LISTED]: 1 } });
  put({ [LISTED]: `${SLEEPS}#[test]\nfn again() {\n    sleep(Duration::from_millis(1));\n}\n`, 'scripts/wait-ceilings.json': { [LISTED]: 2 }, 'crates/fixture/wait-ceilings.json': null });
  const result = run();
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stdout, /^FAIL waits: crates\/fixture\/tests\/waits\.rs: 2 fixed waits .*over its ceiling of 1, the merge base's/m);
});
