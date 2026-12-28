import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { affected, BESIDE, BURST, burstFile, CRITERION, DEFAULT_MIB, dump, expectLastLine, expectStoppedForSize, resultOf, sandbox, TEST, tree, vitestPass } from './helpers.mjs';

const box = sandbox(after);
let run;

before(async () => {
  const fixture = tree(box, { [BURST]: burstFile(box), [BESIDE]: vitestPass });
  run = await affected(box, fixture, [BURST, BESIDE], { extra: { DEEP_AFFECTED_MIN: '3' } });
}, TEST);

test(`${CRITERION.burst} a job that writes 600 MiB in one burst between two looks, with the bound at its default of 256 MiB, ends as the first criterion says: the run ends with its last line and a non-zero exit, the file reads INCONCLUSIVE naming the bound and the log's size, and another job's file reads PASS`, TEST, () => {
  expectLastLine(box, run);
  expectStoppedForSize(box, run, BURST, DEFAULT_MIB);
  assert.equal(resultOf(run, BESIDE), 'PASS', `--results reads ${BESIDE} as ${resultOf(run, BESIDE)}, not PASS\n${dump(box, run)}`);
});
