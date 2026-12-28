import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CRITERIA_OF_5297, readIssue5297From } from './helpers.mjs';

const ID = '#5349.1f44fd3f';

test(`${ID} readIssue returns the two criteria #5297's body lists under ## Acceptance criteria, each with criterionId's ID for its checkbox line`, () => {
  const read = readIssue5297From('filed');
  assert.deepEqual(read?.criteria, CRITERIA_OF_5297, `readIssue read #5297's body as filed as ${JSON.stringify(read)}`);
});
