import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import fc from 'fast-check';
import { readRun } from '../scripts/lanes.mjs';

const IDS = ['tests/a.test.ts › listed', 'tests/a.test.ts › sibling', 'cargo -p r --lib › tests::b', 'tests/c.test.mjs › d'];
const failure = fc.record({ id: fc.constantFrom(...IDS), state: fc.constantFrom('FAIL', 'FAIL', 'BLOCKED', 'INVALID', 'INCONCLUSIVE'), message: fc.constant('failed') });
const run = fc.record({
  failures: fc.array(failure, { maxLength: 6 }),
  passed: fc.subarray(['tests/e.test.ts › passes', 'tests/f.test.ts › passes']),
  noGrant: fc.option(fc.constant('no test grant in 30 minutes'), { nil: undefined }),
});
const listed = fc.dictionary(fc.constantFrom(...IDS), fc.constant('fails on main (#2444)'), { noNullPrototype: true });
const status = fc.constantFrom(null, 0, 1, 2, 101, 128, 137);

function inRoot(read) {
  const cwd = mkdtempSync(join(tmpdir(), 'read-run-'));
  try {
    mkdirSync(join(cwd, 'scripts'));
    return read(cwd);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

test('only a FAIL whose exact ID the baseline lists reads LISTED, and a run is explained only when it exited under 128 with every failure listed or stating its own state, or had no grant', () => {
  inRoot((cwd) => fc.assert(fc.property(run, listed, status, (results, failures, code) => {
    writeFileSync(join(cwd, 'scripts/known-failures.json'), JSON.stringify({ failures, skips: [] }));
    const isListed = ({ id, state }) => state === 'FAIL' && Object.hasOwn(failures, id);
    const read = readRun(results, code, cwd, []);
    assert.deepEqual(read.tests.slice(results.passed.length).map(({ id, state }) => `${state} ${id}`),
      results.failures.map((row) => `${isListed(row) ? 'LISTED' : row.state} ${row.id}`));
    assert.deepEqual(read.unsure.map(({ id, state }) => `${state} ${id}`), results.failures.filter(({ state }) => state !== 'FAIL').map(({ id, state }) => `${state} ${id}`));
    const accounted = results.failures.length > 0 && results.failures.every((row) => row.state !== 'FAIL' || isListed(row));
    assert.equal(read.explained, code !== null && code < 128 && (Boolean(results.noGrant) || accounted));
  }), { includeErrorInReport: true }));
});
