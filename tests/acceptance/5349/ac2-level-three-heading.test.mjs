import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CRITERIA_OF_5297, readIssue5297From } from './helpers.mjs';

const ID = '#5349.cad619b2';

test(`${ID} readIssue returns what main returns for an issue headed ### Acceptance criteria: the checkbox lines up to the next heading, with criterionId's IDs`, () => {
  const read = readIssue5297From('level-3');
  assert.deepEqual(read?.criteria, CRITERIA_OF_5297, `readIssue read #5297's body headed ### Acceptance criteria, with a ### Proof section after it, as ${JSON.stringify(read)}`);
});
