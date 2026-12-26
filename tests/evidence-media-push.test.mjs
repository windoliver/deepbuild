import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const IDENTITY = { GIT_AUTHOR_NAME: 'Fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid', GIT_COMMITTER_NAME: 'Fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid' };
const env = Object.fromEntries(Object.entries({ ...process.env, ...IDENTITY }).filter(([key]) => !/^GIT_(DIR|WORK_TREE|INDEX_FILE|CONFIG_PARAMETERS|CONFIG_COUNT)$/.test(key)));
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', env }).trim();

function checkout(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'evidence-push-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const origin = join(dir, 'origin.git');
  const repo = join(dir, 'repo');
  git(dir, 'init', '-q', '--bare', origin);
  git(dir, 'init', '-q', '-b', 'main', repo);
  mkdirSync(join(repo, 'scripts'));
  mkdirSync(join(repo, 'docs/evidence'), { recursive: true });
  for (const script of ['evidence-media.mjs', 'lint-root.mjs']) copyFileSync(new URL(`../scripts/${script}`, import.meta.url), join(repo, 'scripts', script));
  writeFileSync(join(repo, 'docs/evidence/media-keep.json'), '{}\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '--no-verify', '-m', 'base');
  git(repo, 'remote', 'add', 'origin', origin);
  git(repo, 'push', '-q', 'origin', 'main');
  git(repo, 'fetch', '-q', 'origin');
  return { dir, repo, origin };
}

const run = (repo, ...args) => spawnSync(process.execPath, ['scripts/evidence-media.mjs', ...args], { cwd: repo, encoding: 'utf8', env });

test('two pushes land on the folder ref one after the other, and the rows they write pass the lint', (t) => {
  const { dir, repo, origin } = checkout(t);
  const first = join(dir, 'shot.png');
  const second = join(dir, 'clip.mp4');
  writeFileSync(first, 'first picture bytes');
  writeFileSync(second, 'second recording bytes');

  const one = run(repo, 'push', '7', first);
  assert.equal(one.status, 0, one.stdout + one.stderr);
  const two = run(repo, 'push', '7', second);
  assert.equal(two.status, 0, two.stdout + two.stderr);

  const tip = git(origin, 'rev-parse', 'refs/evidence/7');
  const parent = git(origin, 'rev-parse', `${tip}^`);
  assert.equal(git(origin, 'cat-file', 'blob', `${parent}:docs/evidence/7/shot.png`), 'first picture bytes');
  assert.equal(git(origin, 'cat-file', 'blob', `${tip}:docs/evidence/7/clip.mp4`), 'second recording bytes');
  assert.equal(git(origin, 'branch', '--contains', tip), '');

  const rows = JSON.parse(readFileSync(join(repo, 'docs/evidence/7/media.json'), 'utf8'));
  assert.deepEqual(rows.map(({ name, commit }) => [name, commit]), [['clip.mp4', tip], ['shot.png', parent]]);

  git(repo, 'add', 'docs/evidence/7/media.json');
  git(repo, 'commit', '-q', '--no-verify', '-m', 'rows');
  const lint = run(repo);
  assert.equal(lint.status, 0, lint.stdout);
  assert.match(lint.stdout, /^PASS evidence media: .* the 2 rows this change adds/m);
});
