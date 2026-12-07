import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { HOT, copyLedger, dropIndexes, indexesOn, observeSurfaces, p95, timedRuns } from './helpers.mjs';

const RUNS = 200;
const LIMIT_MS = 2;
const FASTER = 10;

test('AC1: on a 30-day record of 100k events, 5k claims and 2k asks, inbox.read and sessions.read execute in < 2 ms p95 and >= 10x faster than unindexed scans', { timeout: 1_200_000 }, async (t) => {
  const seen = await observeSurfaces(t);
  const unindexed = copyLedger(seen.ledger, join(seen.base, 'unindexed', 'ledger.db'));
  dropIndexes(unindexed, [...HOT].filter((table) => table !== 'events').flatMap((table) => indexesOn(unindexed, table).map(({ name }) => name)));
  const report = [];
  for (const surface of ['inbox.read', 'sessions.read']) {
    const statements = seen.bySurface[surface];
    assert.ok(statements.length > 0, `BLOCKED: ${surface} ran no SQL statement on the record the test could see`);
    const indexed = p95(timedRuns(seen.ledger, statements, RUNS));
    const scanned = p95(timedRuns(unindexed, statements, RUNS));
    t.diagnostic(`${surface}: ${statements.length} statements, p95 ${indexed.toFixed(3)} ms indexed, ${scanned.toFixed(3)} ms unindexed (${(scanned / indexed).toFixed(1)}x), ${RUNS} runs`);
    if (!(indexed < LIMIT_MS)) report.push(`${surface}: p95 ${indexed.toFixed(3)} ms, at least ${LIMIT_MS} ms`);
    if (!(scanned >= FASTER * indexed)) report.push(`${surface}: ${(scanned / indexed).toFixed(1)}x faster than unindexed scans (${indexed.toFixed(3)} vs ${scanned.toFixed(3)} ms p95), under ${FASTER}x`);
  }
  assert.deepEqual(report, [], report.join('\n'));
});
