import assert from 'node:assert/strict';
import test from 'node:test';
import { CRITERIA, lint, record, startingWith, withTree } from './helpers.mjs';

const LIST = 'scripts/adr-path-examples.json';
const adr = { 'docs/adr/0001-first.md': record(['# 1', '', 'An example is `tests/conftest.py` here.']) };

test(`${CRITERIA.list} a listed example with a reason passes and is not reported missing`, () => {
  withTree({ 'scripts/x.mjs': '', ...adr, [LIST]: JSON.stringify({ 'tests/conftest.py': 'an example, no file of ours' }) }, (root) => {
    const run = lint(root);
    assert.equal(run.status, 0, run.shown);
    assert.deepEqual(startingWith(run.lines, 'FAIL'), []);
  });
});

test(`${CRITERIA.list} an entry no record holds any more fails, naming it`, () => {
  const list = JSON.stringify({ 'tests/conftest.py': 'an example', 'tests/gone.py': 'an example once' });
  withTree({ 'scripts/x.mjs': '', ...adr, [LIST]: list }, (root) => {
    const run = lint(root);
    assert.equal(run.status, 1, run.shown);
    assert.deepEqual(startingWith(run.lines, 'FAIL adr-paths:'), [`FAIL adr-paths: ${LIST} tests/gone.py held by no record`]);
  });
});

test(`${CRITERIA.list} an entry with an empty reason fails, naming it`, () => {
  withTree({ 'scripts/x.mjs': '', ...adr, [LIST]: JSON.stringify({ 'tests/conftest.py': '' }) }, (root) => {
    const run = lint(root);
    assert.equal(run.status, 1, run.shown);
    assert.deepEqual(startingWith(run.lines, 'FAIL adr-paths:'), [`FAIL adr-paths: ${LIST} tests/conftest.py has no reason`]);
  });
});

test(`${CRITERIA.list} with docs/adr missing the lint reads BLOCKED with exit 2, never PASS`, () => {
  withTree({ 'scripts/x.mjs': '' }, (root) => {
    const run = lint(root);
    assert.equal(run.status, 2, run.shown);
    assert.equal(startingWith(run.lines, 'BLOCKED adr-paths:').length, 1, run.shown);
    assert.deepEqual(startingWith(run.lines, 'PASS'), []);
  });
});

test(`${CRITERIA.list} with docs/adr holding no record the lint reads BLOCKED with exit 2, never PASS`, () => {
  withTree({ 'scripts/x.mjs': '', 'docs/adr/README.txt': 'none\n' }, (root) => {
    const run = lint(root);
    assert.equal(run.status, 2, run.shown);
    assert.equal(startingWith(run.lines, 'BLOCKED adr-paths:').length, 1, run.shown);
    assert.deepEqual(startingWith(run.lines, 'PASS'), []);
  });
});
