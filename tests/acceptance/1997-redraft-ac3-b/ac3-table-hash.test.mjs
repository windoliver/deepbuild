import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC3, ROWS, firstRowThatDiffers, sha256, tablesOnThreeArchitectures } from './lib.mjs';

test(`${AC3} the edge-case table's results hash the same on arm64, x86_64 under Rosetta 2 and wasm32 in Node's engine`, () => {
  const tables = tablesOnThreeArchitectures();
  const hashes = Object.fromEntries(Object.entries(tables).map(([arch, table]) => [arch, sha256(table)]));
  console.log(`${AC3} table hashes: ${JSON.stringify(hashes)} (x86_64 emulated under Rosetta 2)`);
  const rows = tables.arm64.trimEnd().split('\n');
  assert.equal(rows.length, ROWS, `the table has ${ROWS} rows on arm64, not ${rows.length}`);
  for (const name of ['quat.normalized zero', 'geom.unit zero', 'quat.slerp z30 -z30 t=0.25', 'quat.slerp identity z179 t=0.5', 'srgb_decode 0.04045', 'srgb code=255']) {
    assert.ok(rows.some((line) => line.startsWith(`${name} `)), `the table holds the row ${name}`);
  }
  for (const arch of ['x86_64', 'wasm32']) {
    assert.equal(hashes[arch], hashes.arm64, `the table's hash on ${arch} is the one on arm64; first differing ${firstRowThatDiffers(tables.arm64, tables[arch])}`);
  }
});
