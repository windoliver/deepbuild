import assert from 'node:assert/strict';
import test from 'node:test';
import { CHECKOUT, CRITERIA, DIST, HEX40, HOUR, SETS, SETS_FILE, assertCommitsNamed, envFor, git, gitStatus, gitText, leased, objectsAddedUnder, plantPlayerChange, plantTree, readSets, sha256 } from './helpers.mjs';

const LIMIT = 100_000;
const tipOf = (root, set) => (gitStatus(root, ['rev-parse', '--verify', '-q', `refs/player/${set}^{commit}`]) === 0 ? gitText(root, ['rev-parse', `refs/player/${set}^{commit}`]).trim() : null);
const isAncestor = (root, older, newer) => gitStatus(root, ['merge-base', '--is-ancestor', older, newer]) === 0;

test(`${CRITERIA.history} a change to a crate the player links, with all three sets built again by scripts/player-wasm.mjs and committed, adds under 100,000 bytes of objects under ${DIST} to main's history, and each set's new bytes sit on refs/player/<set> under the commit sets.json names`, { timeout: 8 * HOUR }, () => {
  assertCommitsNamed(CHECKOUT);
  const named = readSets(CHECKOUT).sets;

  const root = plantTree('history');
  const before = gitText(root, ['rev-parse', 'HEAD']).trim();
  const tips = Object.fromEntries(SETS.map((set) => [set, tipOf(root, set)]));
  plantPlayerChange(root);
  const run = leased(root, [process.execPath, 'scripts/player-wasm.mjs'], envFor('wasm-target'));
  assert.equal(run.status, 0, `node scripts/player-wasm.mjs builds the three sets again\n${run.shown}`);
  git(root, ['add', '--all', '--', 'crates/deep-player']);
  git(root, ['commit', '-q', '-m', 'Planted: a change to a crate the player links, with the three player sets built again']);
  const after = gitText(root, ['rev-parse', 'HEAD']).trim();

  const rebuilt = readSets(root).sets;
  for (const set of SETS) {
    const { path, sha256: hash, commit } = rebuilt[set].wasm;
    assert.notEqual(hash, named[set].wasm.sha256, `the fixture: the planted change gives the ${set} set new bytes`);
    assert.match(String(commit), HEX40, `the rebuilt ${SETS_FILE} names the commit that holds the ${set} set's bytes`);
    assert.equal(sha256(git(root, ['cat-file', 'blob', `${commit}:${path}`], { encoding: null })), hash, `the commit ${commit} holds the ${set} set's new bytes at ${path}`);
    assert.equal(isAncestor(root, commit, after), false, `the commit ${commit} that holds the ${set} set's bytes is outside main's history`);
    const tip = tipOf(root, set);
    assert.ok(tip, `refs/player/${set} names a commit`);
    assert.ok(isAncestor(root, commit, tip), `refs/player/${set} (${tip}) reaches the commit ${commit} that holds the ${set} set's new bytes`);
    if (tips[set]) assert.ok(isAncestor(root, tips[set], tip), `refs/player/${set} moved on from its previous tip ${tips[set]}`);
  }

  const added = objectsAddedUnder(root, before, after, DIST);
  const total = added.reduce((sum, { size }) => sum + size, 0);
  const listed = added.map(({ size, path }) => `${size} ${path}`).join('\n');
  assert.ok(total < LIMIT, `the change adds ${total} bytes of objects under ${DIST} to main's history, under ${LIMIT}:\n${listed}`);
});
