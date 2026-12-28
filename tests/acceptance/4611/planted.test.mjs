import assert from 'node:assert/strict';
import test from 'node:test';
import { CRITERIA, lint, record, startingWith, withTree } from './helpers.mjs';

const adr = (spans) => ({ 'docs/adr/0001-first.md': record(['# 1', '', ...spans.map((span) => `It lives in \`${span}\`.`)]) });

test(`${CRITERIA.planted} a record naming a path from the root that no tracked file or folder holds fails, naming the record, the line and the path`, () => {
  withTree({ 'scripts/real.mjs': '', ...adr(['scripts/real.mjs', 'scripts/gone.mjs']) }, (root) => {
    const run = lint(root);
    assert.equal(run.status, 1, run.shown);
    const found = startingWith(run.lines, 'FAIL adr-paths:');
    assert.equal(found.length, 1, run.shown);
    assert.ok(found[0].startsWith('FAIL adr-paths: docs/adr/0001-first.md:4 scripts/gone.mjs'), run.shown);
  });
});

test(`${CRITERIA.planted} a short path that two tracked files end in fails, naming both files`, () => {
  const files = { 'crates/a/packs/entries.rs': '', 'crates/b/packs/entries.rs': '', ...adr(['packs/entries.rs']) };
  withTree(files, (root) => {
    const run = lint(root);
    assert.equal(run.status, 1, run.shown);
    const found = startingWith(run.lines, 'FAIL adr-paths: docs/adr/0001-first.md:3 packs/entries.rs');
    assert.equal(found.length, 1, run.shown);
    assert.ok(found[0].includes('crates/a/packs/entries.rs') && found[0].includes('crates/b/packs/entries.rs'), run.shown);
  });
});

test(`${CRITERIA.planted} a short path that a single tracked file ends in, and a tracked folder from the root, pass`, () => {
  const files = { 'crates/a/packs/entries.rs': '', 'crates/b/other/entries.rs': '', 'scripts/x.mjs': '', ...adr(['packs/entries.rs', 'scripts']) };
  withTree(files, (root) => {
    const run = lint(root);
    assert.equal(run.status, 0, run.shown);
    assert.equal(startingWith(run.lines, 'PASS adr-paths: read ').length, 1, run.shown);
    assert.deepEqual(startingWith(run.lines, 'FAIL'), []);
  });
});
