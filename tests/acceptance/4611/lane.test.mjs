import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { checks } from '../../../scripts/lanes.mjs';
import { CRITERIA, movedFileFails } from './helpers.mjs';

const TWIN = join(import.meta.dirname, 'twins/crates-only-lint/adr-paths.mjs');

test(`${CRITERIA.lane} the lint lane runs scripts/adr-paths.mjs`, () => {
  const lint = checks.find(({ name }) => name === 'lint');
  assert.ok(lint.commands.some((command) => command[0] === process.execPath && command[1] === 'scripts/adr-paths.mjs'));
});

test(`${CRITERIA.lane} moving a script a record names, leaving the record, fails the lint naming the record, line and new place`, () => {
  movedFileFails(undefined);
});

test(`${CRITERIA.lane} a planted lint reading only paths starting at crates/ misses the moved script and fails this test`, () => {
  assert.throws(() => movedFileFails(TWIN), assert.AssertionError);
});
