import assert from 'node:assert/strict';
import test from 'node:test';
import { askProbe, buildProbe, MULTIBYTE_HASH, tableVerdict, writeTableCase } from './helpers.mjs';

test('#2141 AC2 a table asset sha256 of a 3-byte character and 61 hex digits is inlined as asset_missing naming the column, with no panic', () => {
  assert.equal(Buffer.byteLength(MULTIBYTE_HASH), 64);
  const built = buildProbe();
  assert.ok(built.binary, built.refused);
  const { doc, evidence } = writeTableCase(MULTIBYTE_HASH);
  const run = askProbe(built.binary, ['table', doc, evidence]);
  assert.ok(tableVerdict(run), `the inliner answered ${JSON.stringify(run.answer)} with exit ${run.status}${run.signal ? ` (${run.signal})` : ''}:\n${run.stderr}`);
});

test('#2141 AC2 planted twin: an inliner that tests the byte length and slices at byte 2 is refused', () => {
  const built = buildProbe();
  assert.ok(built.binary, built.refused);
  const { doc, evidence } = writeTableCase(MULTIBYTE_HASH);
  const run = askProbe(built.binary, ['table-planted-byte-slice', doc, evidence]);
  assert.equal(tableVerdict(run), false, `the planted inliner answered ${JSON.stringify(run.answer)} with exit ${run.status}`);
  assert.match(run.stderr, /char boundary/);
});
