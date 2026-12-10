import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { SURFACES, copyLedger, dropIndexes, indexesOn, observeSurfaces, scansOf } from './helpers.mjs';

let observed;
const observe = (t) => (observed ??= observeSurfaces(t));

test('AC1: inbox.read, sessions.read, status.read, ask.card and claim/verdict lookups on a 30-day record plan every hot table read as SEARCH with zero SCAN', { timeout: 900_000 }, async (t) => {
  const seen = await observe(t);
  for (const surface of SURFACES) assert.ok(seen.bySurface[surface].length > 0, `BLOCKED: ${surface} ran no SQL statement on the record the test could see`);
  const lookups = seen.bySurface['changes.read'].filter(({ sql }) => /\b(claims|verdicts)\b/.test(sql));
  assert.ok(lookups.length > 0, `BLOCKED: changes.read ran no claim or verdict lookup: ${seen.bySurface['changes.read'].map(({ sql }) => sql).join('\n')}`);
  const report = [];
  for (const surface of SURFACES) {
    const { scans, searches } = scansOf(seen.ledger, seen.bySurface[surface]);
    if (scans.length) report.push(`${surface}: ${scans.length} SCAN of a hot table:\n  ${scans.join('\n  ')}`);
    if (!searches) report.push(`${surface}: no SEARCH of a hot table at all`);
  }
  assert.deepEqual(report, [], `query plans on the 30-day record (${seen.events} events, 5k claims, 2k asks):\n${report.join('\n')}`);
});

test('AC1: a planted schema omitting the asks(status, deadline) index fails the query-plan check', { timeout: 900_000 }, async (t) => {
  const seen = await observe(t);
  const omitted = indexesOn(seen.ledger, 'asks').filter(({ columns }) => columns[0] === 'status' && columns[1] === 'deadline');
  assert.ok(omitted.length > 0, `the record holds no asks(status, deadline) index to omit; its asks indexes: ${JSON.stringify(indexesOn(seen.ledger, 'asks'))}`);
  const planted = copyLedger(seen.ledger, join(seen.base, 'planted', 'ledger.db'));
  dropIndexes(planted, omitted.map(({ name }) => name));
  const statements = SURFACES.flatMap((surface) => seen.bySurface[surface]);
  const { scans } = scansOf(planted, statements);
  assert.ok(scans.some((line) => line.startsWith('asks: ')), `with ${omitted.map(({ name }) => name).join(', ')} dropped the check must report a SCAN of asks; it reported: ${scans.join('\n') || 'none'}`);
});
