import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { REPO, settle } from './drive.mjs';
import { knownFailureProblems } from './judges.mjs';

const AC3 = 'AC3 #2382.2c55cef0';
const RECORD = 'scripts/known-failures.json';

test(`${AC3} ${RECORD} lists no (clippy:: line under canvas-lint:`, () => {
  let text;
  try {
    text = readFileSync(join(REPO, RECORD), 'utf8');
  } catch (error) {
    throw Error(`BLOCKED: ${RECORD} can't be read (${error.code}), so what it lists is not known`);
  }
  settle(AC3, knownFailureProblems(text));
});
