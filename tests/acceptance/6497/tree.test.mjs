import assert from 'node:assert/strict';
import test from 'node:test';
import { taggedTestsAcrossTheTree } from './tree.mjs';

test('#6497.fd293285 on the repository\'s own tree, every test whose name carries a tag of an issue is in a file the lane takes for that issue exactly when the whole-text selection takes it', { timeout: 600_000 }, () => {
  const { mismatches, throughImports } = taggedTestsAcrossTheTree();
  assert.ok(throughImports.length > 0, 'no test on the tree whose name takes its tag from an import');
  assert.deepEqual(mismatches, [], `tests the lane and the whole-text selection take differently, of ${throughImports.length} whose tag comes through an import`);
});
