import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { CHECKOUT, CRITERIA, DOCS, HOUR, SETS, SETS_FILE, assertCommitsNamed, buildShow, gitStatus, olderBlob, plantTree, readSets, seededBytes, sha256, showBinary, wasmPath, webExport } from './helpers.mjs';

const PLAYER_HASH_ON_THE_BASE = {
  figure: 'b0d3cdc80649e8f152b11ca171e95d0f01ce56568bb64956c82f731f48287bde',
  game2d: '0ae76d371de1095c7517e752d72c79b79f026056ce070d66c47990165f37ac2c',
  full: '7131f2883feb989ff1871417b3d2c9cf7ad095d69b2f26817c7c004827147a88',
};
const NOWHERE = createHash('sha1').update('a commit no repository holds: #4076').digest('hex');

const lineOf = (run, state, set) => run.stderr.split('\n').map((line) => line.trim()).filter((line) => line.startsWith(`${state} player set ${set}:`));
const otherLines = (run, state, set) => run.stderr.split('\n').map((line) => line.trim()).filter((line) => /^(?:FAIL|BLOCKED) player set /.test(line) && !line.startsWith(`${state} player set ${set}:`));

function setsWith(root, committed, edit) {
  const sets = JSON.parse(committed);
  edit(sets.sets);
  writeFileSync(join(root, SETS_FILE), `${JSON.stringify(sets, null, 2)}\n`);
}

function refused(root, state, set, why) {
  const run = buildShow(root);
  assert.notEqual(run.status, 0, `${why}: the build of deep-show fails\n${run.shown}`);
  const lines = lineOf(run, state, set);
  assert.equal(lines.length > 0, true, `${why}: the build's output has a line starting "${state} player set ${set}:"\n${run.shown}`);
  assert.deepEqual(otherLines(run, state, set), [], `${why}: no other set's line and no line in another state\n${run.shown}`);
  return lines.join('\n');
}

function laidAndBuilt(root) {
  const run = buildShow(root);
  assert.equal(run.status, 0, `with each set's bytes absent or a stale copy git holds, the build of deep-show passes\n${run.shown}`);
  const named = readSets(root).sets;
  for (const set of SETS) {
    const path = join(root, wasmPath(set));
    assert.ok(existsSync(path), `the build laid ${wasmPath(set)}`);
    assert.equal(sha256(readFileSync(path)), named[set].wasm.sha256, `the build laid ${wasmPath(set)} with the SHA-256 ${SETS_FILE} names`);
  }
}

test(`${CRITERIA.build} a build of deep-show fails planted bytes naming both hashes, fails git's bytes of another SHA-256 naming both hashes, reads BLOCKED naming the set and the fetch when the set's commit can't be read, and lays and embeds each set's bytes as sets.json names them`, { timeout: 6 * HOUR }, (t) => {
  assertCommitsNamed(CHECKOUT);
  const root = plantTree('build');
  const committed = readFileSync(join(root, SETS_FILE), 'utf8');
  t.after(() => {
    if (readFileSync(join(root, SETS_FILE), 'utf8') !== committed) writeFileSync(join(root, SETS_FILE), committed);
  });
  const named = JSON.parse(committed).sets;
  const figure = join(root, wasmPath('figure'));

  const planted = seededBytes(4076, 65_536);
  writeFileSync(figure, planted);
  const plantedLine = refused(root, 'FAIL', 'figure', `with planted bytes at ${wasmPath('figure')}`);
  assert.ok(plantedLine.includes(sha256(planted)), `the line names the planted bytes' SHA-256 ${sha256(planted)}: ${plantedLine}`);
  assert.ok(plantedLine.includes(named.figure.wasm.sha256), `the line names the SHA-256 ${SETS_FILE} names, ${named.figure.wasm.sha256}: ${plantedLine}`);

  rmSync(figure, { force: true });
  const older = olderBlob(root, 'figure');
  setsWith(root, committed, (sets) => { sets.figure.wasm.commit = older.commit; });
  const otherLine = refused(root, 'FAIL', 'figure', `with ${SETS_FILE} naming the commit ${older.commit}, which holds an earlier figure set`);
  assert.ok(otherLine.includes(older.sha256), `the line names the SHA-256 of git's bytes, ${older.sha256}: ${otherLine}`);
  assert.ok(otherLine.includes(named.figure.wasm.sha256), `the line names the SHA-256 ${SETS_FILE} names, ${named.figure.wasm.sha256}: ${otherLine}`);

  assert.notEqual(gitStatus(root, ['cat-file', '-e', `${NOWHERE}^{commit}`]), 0, `the fixture: the planted copy's repository holds no commit ${NOWHERE}`);
  setsWith(root, committed, (sets) => { sets.figure.wasm.commit = NOWHERE; });
  const blockedLine = refused(root, 'BLOCKED', 'figure', `with ${SETS_FILE} naming the commit ${NOWHERE}, which the repository doesn't hold`);
  assert.ok(blockedLine.includes('git fetch origin refs/player/figure:refs/player/figure'), `the line names the fetch git fetch origin refs/player/figure:refs/player/figure: ${blockedLine}`);

  writeFileSync(join(root, SETS_FILE), committed);
  writeFileSync(join(root, wasmPath('game2d')), olderBlob(root, 'game2d').bytes);
  laidAndBuilt(root);
});

test(`${CRITERIA.hash} the web export of one document per set, from a deep-show whose build laid the sets from git, writes the base's player.hash: figure, game2d and full`, { timeout: 6 * HOUR }, (t) => {
  assertCommitsNamed(CHECKOUT);
  const root = plantTree('build');
  laidAndBuilt(root);
  const scratch = mkdtempSync(join(tmpdir(), 'deep-4076-exports-'));
  t.after(() => rmSync(scratch, { recursive: true, force: true }));
  const got = {};
  for (const set of SETS) {
    const run = webExport(showBinary(), root, DOCS[set], scratch);
    assert.equal(run.reply?.outcome, 'exported', `the ${set} document is exported\n${run.shown}`);
    assert.equal(run.reply.receipt?.player?.module_set, set, `the ${set} document's receipt names the module set ${set}\n${run.shown}`);
    got[set] = run.reply.receipt.player.hash;
  }
  assert.deepEqual(got, PLAYER_HASH_ON_THE_BASE, "each set's player.hash is the base's");
});
