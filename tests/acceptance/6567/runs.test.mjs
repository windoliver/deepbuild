import assert from 'node:assert/strict';
import test from 'node:test';
import { EDITED_SECOND, FIRST, UNIT, buildsOf, partOf, proofOnTwoSuites, unitSource } from './helpers.mjs';

const LIMIT = { timeout: 1_200_000 };

test('#6567.3e018925 a left-alone test that fails on the change reads FAIL on the change with no wrong program of it built', LIMIT, (t) => {
  const result = proofOnTwoSuites(t, { commits: partOf({ ...EDITED_SECOND, [UNIT]: unitSource(2) }), lanes: ['before'] });
  assert.ok(result.stateLines.some((line) => line.startsWith(`FAIL before: ${FIRST.key}: fails on the change (`)), `missing the FAIL line of ${FIRST.key}\n${result.shown}`);
  assert.equal(buildsOf(result, FIRST), 0, `workspace builds of ${FIRST.twin}\n${result.shown}`);
  assert.equal(result.status, 1, result.shown);
});

test('#6567.3e018925 a left-alone test that fails on the merge base at its assertion and passes on the change reads PASS with no wrong program of it built', LIMIT, (t) => {
  const result = proofOnTwoSuites(t, { commits: partOf({ ...EDITED_SECOND, [UNIT]: unitSource(1) }), baseUnit: 2, lanes: ['before'] });
  assert.ok(result.stateLines.includes(`PASS before: ${FIRST.key}: failed on the merge base at its assertion`), `missing the PASS line of ${FIRST.key}\n${result.shown}`);
  assert.equal(buildsOf(result, FIRST), 0, `workspace builds of ${FIRST.twin}\n${result.shown}`);
});
