import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { digestMoves, mergeBase, prBody, ROOT, unnamedGoldens, unnamedMoves } from '../1895/helpers.mjs';

const OWN = 'tests/acceptance/1895-redraft-ids/';
const run = (command, args) => spawnSync(command, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 30 });

function originUrl() {
  const own = run('git', ['remote', 'get-url', 'origin']);
  if (own.status === 0 && own.stdout.trim()) return own.stdout.trim();
  const alternates = join(ROOT, '.git/objects/info/alternates');
  if (!existsSync(alternates)) return null;
  const common = dirname(readFileSync(alternates, 'utf8').split('\n')[0].trim());
  const theirs = run('git', ['--git-dir', common, 'remote', 'get-url', 'origin']);
  return theirs.status === 0 && theirs.stdout.trim() ? theirs.stdout.trim() : null;
}

function pullRequestBody() {
  const own = prBody();
  if (own !== null) return own;
  const repo = originUrl()?.match(/github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?\/?$/)?.[1];
  const head = run('git', ['rev-parse', 'HEAD']);
  if (!repo || head.status !== 0) return null;
  const found = run('gh', ['pr', 'list', '--repo', repo, '--state', 'all', '--search', head.stdout.trim(), '--json', 'body']);
  if (found.status !== 0) return null;
  const [pr] = JSON.parse(found.stdout || '[]');
  return pr ? pr.body : null;
}

function workingChanges(base) {
  const names = run('git', ['diff', '-z', '--name-only', base]).stdout.split('\0').filter((path) => path && !path.startsWith(OWN));
  const before = (path) => {
    const shown = run('git', ['show', `${base}:${path}`]);
    return shown.status === 0 ? shown.stdout : '';
  };
  const after = (path) => (existsSync(join(ROOT, path)) ? readFileSync(join(ROOT, path), 'utf8') : '');
  return names.map((path) => ({ path, before: before(path), after: after(path) }));
}

test('#1895.0e0de3dd every digest that changes is named in the PR with its old and new value, and no other golden moves', () => {
  const base = mergeBase();
  if (!base) throw new Error('BLOCKED: no merge base of HEAD and origin/main');
  const body = pullRequestBody();
  if (body === null) throw new Error('BLOCKED: no pull request for this branch or its head commit, so no digest list to read');
  const files = workingChanges(base);
  const moves = unnamedMoves(digestMoves(files), body);
  assert.deepEqual(moves.map(({ path, side, digest }) => `${path}: ${side} ${digest}`), [], 'digests changed that the PR does not name');
  assert.deepEqual(unnamedGoldens(files.map((f) => f.path), body), [], 'golden files changed that the PR does not name');
});

test('1895 planted case: a kit digest moved without being named in the PR is found', () => {
  const before = '{"core": {"digest": "e1aa3220f201f39a3345ff17dded336d674141e017acd6250d1ab41f93b5bc61"}}';
  const after = '{"core": {"digest": "0000000000000000000000000000000000000000000000000000000000000001"}}';
  const moves = digestMoves([{ path: 'crates/deep-show/kit-ledger.json', before, after }]);
  assert.equal(unnamedMoves(moves, 'core: e1aa3220f201f39a3345ff17dded336d674141e017acd6250d1ab41f93b5bc61 ->').length, 1);
  assert.equal(unnamedMoves(moves, 'nothing moves').length, 2);
  assert.deepEqual(unnamedGoldens(['tests/goldens/422/a.png'], 'nothing moves'), ['tests/goldens/422/a.png']);
});
