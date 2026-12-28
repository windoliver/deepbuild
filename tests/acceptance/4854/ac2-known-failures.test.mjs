import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { KNOWN } from './helpers.mjs';

const FOLDER = 'tests/acceptance/331-redraft-ac8-b/';

test('#4854.67fc5038 scripts/known-failures.json lists nothing under lint for tests/acceptance/331-redraft-ac8-b/', () => {
  const known = JSON.parse(readFileSync(KNOWN, 'utf8'));
  assert.equal(typeof known.lint, 'object', 'known-failures.json still has its lint list');
  assert.notEqual(known.lint, null, 'known-failures.json still has its lint list');
  assert.ok(Object.keys(known).length > 1, 'known-failures.json keeps its other lists');
  assert.deepEqual(Object.keys(known.lint).filter((key) => key.includes(FOLDER)), []);
});
