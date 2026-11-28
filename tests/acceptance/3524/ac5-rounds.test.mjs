import test from 'node:test';
import { commitsOfCheckout, evidenceBytes, recordOfRounds, referenceMacs } from './drive.mjs';
import { AC, RECORD, roundsProblems, settle } from './judge.mjs';

const TAG = `AC5 ${AC[5]}`;

test(`${TAG} with #3444's harness, over five alternated rounds on one Mac, the geometry pass's encode time on the forest is lower than the merge base's by the paired differences' median, each run reading the flag back from its instance: on for the merge base, off for the change`, async () => {
  const record = recordOfRounds();
  if (typeof record === 'string') settle(TAG, [`${RECORD} is ${record}`]);
  settle(TAG, roundsProblems(record, { bytesOf: evidenceBytes, commits: commitsOfCheckout(), references: await referenceMacs() }));
});
