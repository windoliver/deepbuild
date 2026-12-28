import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { REPO, cargoKtx2Test, linesStarting, lockedBasisu, plantedLockTree, runLint, scratch } from './helpers.mjs';

test('#1996.19035686 on this checkout the lint finds the transcoder version in a texture map\'s key equal to the one the lock file pins', (t) => {
  const pinned = lockedBasisu(readFileSync(join(REPO, 'Cargo.lock'), 'utf8'));
  assert.ok(pinned, 'Cargo.lock pins a basisu version');
  const r = runLint();
  t.diagnostic(r.shown);
  assert.equal(linesStarting(r.stdout, 'FAIL ').length, 0, `no FAIL line on this checkout:\n${r.shown}`);
  assert.ok(linesStarting(r.stdout, 'PASS key versions').length === 1, `the lint prints PASS key versions:\n${r.shown}`);
  assert.equal(r.status, 0, `the lint passes on this checkout:\n${r.shown}`);
});

test('#1996.19035686 a planted build whose lock pins another basisu version while the key keeps the old string fails the lint, naming both versions', (t) => {
  const root = scratch(t, 'lock');
  const { pinned, other } = plantedLockTree(root);
  const r = runLint(root);
  t.diagnostic(r.shown);
  const fails = linesStarting(r.stdout, 'FAIL key versions: ');
  assert.ok(fails.some((l) => l.includes(pinned) && l.includes(other)), `a FAIL key versions line names the key's basisu ${pinned} and the lock's basisu ${other}:\n${r.shown}`);
  assert.equal(linesStarting(r.stdout, 'PASS key versions').length, 0, `no PASS line:\n${r.shown}`);
  assert.equal(r.status, 1, `the lint fails:\n${r.shown}`);
});

test('#1996.19035686 with the key\'s transcoder version equal to the lock file\'s, a second load of a KTX2 map the test writes is kept under the first load\'s key, so it transcodes nothing', (t) => {
  const r = cargoKtx2Test();
  t.diagnostic(r.shown);
  assert.match(r.output, /test result: ok\. 1 passed; 0 failed/, `cargo test -p deep-codecs --test acceptance_1996_transcoder_key runs tests/acceptance/1996/transcoder_key.rs and its one test passes:\n${r.shown}`);
  assert.equal(r.status, 0, `the Rust test passes:\n${r.shown}`);
});
