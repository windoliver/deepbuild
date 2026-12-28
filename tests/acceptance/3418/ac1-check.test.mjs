import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PLAIN, baseLists, currentFiles, here, runCheck } from './helpers.mjs';

const failLines = (output) => output.split('\n').filter((line) => /^FAIL/.test(line));

test('AC1 the check fails the merge base lists, naming finished and stuck, and says done is not named', () => {
  const ran = runCheck(baseLists());
  const fails = failLines(ran.output).join('\n');
  assert.notEqual(ran.status, 0, ran.output);
  assert.match(fails, /\bfinished\b/);
  assert.match(fails, /\bstuck\b/);
  assert.doesNotMatch(fails, /says done/);
});

test('AC1 the check passes this tree, with says done kept as one idea and its reason in the check', () => {
  const ran = runCheck(currentFiles());
  assert.equal(ran.status, 0, ran.output);
  assert.match(ran.output, /^PASS/m);
  assert.match(here('scripts/plain-states-check.mjs'), /says done/);
});

test('AC1 a planted plain word that equals a state word fails, naming the word and both rows', () => {
  const files = currentFiles();
  const plain = JSON.parse(files[PLAIN]);
  plain.words['plantedtechnicalterm'] = 'queued';
  files[PLAIN] = JSON.stringify(plain, null, 2);
  const ran = runCheck(files);
  const fails = failLines(ran.output).join('\n');
  assert.notEqual(ran.status, 0, ran.output);
  assert.match(fails, /queued/);
  assert.match(fails, /plantedtechnicalterm/);
});

test('AC1 a planted plain word equal to the state word stuck fails, so a repair that only renames one list passes only when the lists differ', () => {
  const files = currentFiles();
  const plain = JSON.parse(files[PLAIN]);
  plain.words['plantedtechnicalterm'] = 'stuck';
  files[PLAIN] = JSON.stringify(plain, null, 2);
  const ran = runCheck(files);
  assert.notEqual(ran.status, 0, ran.output);
  assert.match(failLines(ran.output).join('\n'), /stuck/);
});
