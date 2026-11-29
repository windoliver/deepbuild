import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

test("the secrets rule passes a test's own HOME under <tmp> and still fails a machine's home folder", (t) => {
  const copy = mkdtempSync(join(tmpdir(), 'repo-rules-temp-home-'));
  t.after(() => rmSync(copy, { recursive: true, force: true }));
  mkdirSync(join(copy, 'scripts'));
  cpSync(join(root, 'scripts/repo-rules.mjs'), join(copy, 'scripts/repo-rules.mjs'));
  const home = ['', 'home', 'fixture-user', ''].join('/');
  writeFileSync(join(copy, 'record.txt'), [`{"bay":"<tmp>${home}1/base"}`, `{"bay":"${home}1/base"}`, ''].join('\n'));
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
  execFileSync('git', ['init', '-q'], { cwd: copy, env });
  writeFileSync(join(copy, '.git/info/exclude'), 'scripts/\n');
  const run = spawnSync(process.execPath, ['scripts/repo-rules.mjs'], { cwd: copy, env, encoding: 'utf8' });
  const secrets = run.stdout.split('\n').filter((line) => /^[A-Z]+ secrets: /.test(line));
  assert.deepEqual(secrets, ['FAIL secrets: record.txt:2:9: home path'], run.stderr);
});
