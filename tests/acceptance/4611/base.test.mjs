import assert from 'node:assert/strict';
import test from 'node:test';
import { adrCount, CRITERIA, lint, record, startingWith, withTree } from './helpers.mjs';

test(`${CRITERIA.base} the real tree passes and the line says how many paths in how many records it read`, () => {
  const run = lint();
  assert.equal(run.status, 0, run.shown);
  const pass = startingWith(run.lines, 'PASS adr-paths:');
  assert.equal(pass.length, 1, run.shown);
  const [, paths, records] = pass[0].match(/^PASS adr-paths: read (\d+) paths in (\d+) records$/) ?? [];
  assert.ok(Number(paths) >= 1378, pass[0]);
  assert.equal(Number(records), adrCount(), pass[0]);
  assert.deepEqual(startingWith(run.lines, 'FAIL'), []);
});

test(`${CRITERIA.base} a record naming the two files ADR 0053 named, now under kinds/, fails at lines 8 and 23 with each path and its new place`, () => {
  const text = record([
    '# 0053: The example ladder',
    '',
    'filler',
    'filler',
    'filler',
    'filler',
    'filler',
    'The ladder is `crates/deep-show/src/ladder.rs` today.',
    ...Array(14).fill('filler'),
    'The corpus is `crates/deep-show/src/corpus_run.rs` today.',
  ]);
  const files = {
    'crates/deep-show/src/kinds/ladder.rs': '',
    'crates/deep-show/src/kinds/corpus_run.rs': '',
    'docs/adr/0053-the-example-ladder.md': text,
  };
  withTree(files, (root) => {
    const run = lint(root);
    assert.equal(run.status, 1, run.shown);
    const found = startingWith(run.lines, 'FAIL adr-paths:');
    assert.equal(found.length, 2, run.shown);
    const first = found.find((line) => line.startsWith('FAIL adr-paths: docs/adr/0053-the-example-ladder.md:8 crates/deep-show/src/ladder.rs'));
    const second = found.find((line) => line.startsWith('FAIL adr-paths: docs/adr/0053-the-example-ladder.md:23 crates/deep-show/src/corpus_run.rs'));
    assert.ok(first?.includes('crates/deep-show/src/kinds/ladder.rs'), run.shown);
    assert.ok(second?.includes('crates/deep-show/src/kinds/corpus_run.rs'), run.shown);
  });
});
