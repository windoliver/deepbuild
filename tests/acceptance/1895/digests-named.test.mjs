import assert from 'node:assert/strict';
import test from 'node:test';
import { changedFiles, digestMoves, mergeBase, prBody, unnamedGoldens, unnamedMoves } from './helpers.mjs';

test('#1895 every digest that changes is named in the PR with its old and new value, and no other golden moves', () => {
  const base = mergeBase();
  if (!base) assert.fail('BLOCKED: no merge base of HEAD and origin/main');
  const body = prBody();
  if (body === null) assert.fail('BLOCKED: no pull request for this branch, so no digest list to read');
  const files = changedFiles(base);
  const moves = unnamedMoves(digestMoves(files), body);
  assert.deepEqual(moves.map(({ path, side, digest }) => `${path}: ${side} ${digest}`), [], 'digests changed that the PR does not name');
  assert.deepEqual(unnamedGoldens(files.map((f) => f.path), body), [], 'golden files changed that the PR does not name');
});

test('#1895 planted twin: a kit digest moved without being named in the PR is found', () => {
  const before = '{"core": {"digest": "e1aa3220f201f39a3345ff17dded336d674141e017acd6250d1ab41f93b5bc61"}}';
  const after = '{"core": {"digest": "0000000000000000000000000000000000000000000000000000000000000001"}}';
  const moves = digestMoves([{ path: 'crates/deep-show/kit-ledger.json', before, after }]);
  assert.equal(unnamedMoves(moves, 'core: e1aa3220f201f39a3345ff17dded336d674141e017acd6250d1ab41f93b5bc61 ->').length, 1);
  assert.equal(unnamedMoves(moves, 'nothing moves').length, 2);
  assert.deepEqual(unnamedGoldens(['tests/goldens/422/a.png'], 'nothing moves'), ['tests/goldens/422/a.png']);
});
