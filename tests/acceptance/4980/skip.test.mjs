import assert from 'node:assert/strict';
import test from 'node:test';
import { readRootFile, RETIRED_4382_TEST, skipIds } from './helpers.mjs';

const KNOWN_FAILURES = 'known-failures/acceptance-4382.json';

test('#4980 AC3 the #4382 test of fewer than 350 packages keeps its skip in known-failures/acceptance-4382.json', () => {
  const ids = skipIds(readRootFile(KNOWN_FAILURES));
  assert.ok(ids.includes(RETIRED_4382_TEST), `${KNOWN_FAILURES} no longer skips ${RETIRED_4382_TEST}; it skips ${ids.join(' | ')}`);
});

test('#4980 AC3 planted: a known-failures file that dropped the 350-package skip reads as missing it', () => {
  const kept = JSON.parse(readRootFile(KNOWN_FAILURES));
  const dropped = JSON.stringify({ skips: kept.skips.filter(({ id }) => id !== RETIRED_4382_TEST) });
  assert.ok(!skipIds(dropped).includes(RETIRED_4382_TEST), 'a file without the 350-package skip reads as keeping it');
  assert.ok(skipIds(dropped).length > 0, 'the planted file keeps the other #4382 skips');
});
