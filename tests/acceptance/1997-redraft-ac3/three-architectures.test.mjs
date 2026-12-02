import assert from 'node:assert/strict';
import test from 'node:test';
import { AC3, firstDifferingRow, hashOfResults, tableOn } from './lib.mjs';

const DEFINITIONS = [
  'deep-canvas.color.decode', 'deep-canvas.color.encode',
  'deep-canvas-marks.finish.decode', 'deep-canvas-marks.finish.encode',
  'deep-canvas-scene3d.light.base_color', 'deep-canvas-scene3d.sky.top',
  'deep-canvas-scene3d.geom.unit', 'deep-canvas.camera.screen_basis',
  'deep-canvas-motion.quat.normalized', 'deep-canvas-motion.quat.slerp',
];

test(`${AC3} the edge-case table's results hash the same on arm64, x86_64 and wasm32`, { timeout: 7_200_000 }, () => {
  const tables = ['arm64', 'x86_64', 'wasm32'].map(tableOn);
  const ran = { arm64: 'aarch64', x86_64: 'x86_64', wasm32: 'wasm32' };
  for (const t of tables) assert.equal(t.ran, ran[t.arch], `BLOCKED: the ${t.arch} table ran as ${t.ran}`);
  for (const t of tables) assert.equal(t.rows.length, t.count, `BLOCKED: the ${t.arch} table printed ${t.rows.length} of its ${t.count} rows`);
  const [arm] = tables;
  for (const definition of DEFINITIONS) assert.ok(arm.rows.some((row) => row.startsWith(`${definition}\t`)), `BLOCKED: the table holds no row for ${definition}`);
  const refused = arm.rows.filter((row) => row.split('\t')[2].startsWith('refused'));
  assert.deepEqual(refused, [], `BLOCKED: the surface refused rows the table reads: ${refused.slice(0, 3).join('; ')}`);
  const hashes = Object.fromEntries(tables.map((t) => [t.arch, hashOfResults(t.rows)]));
  console.log(`${AC3} ${arm.rows.length} rows; sha256 ${Object.entries(hashes).map(([arch, hash]) => `${arch} ${hash}`).join(', ')}`);
  for (const other of tables.slice(1)) {
    assert.equal(hashes[other.arch], hashes.arm64, `the table's results hash differently on arm64 and ${other.arch}; first differing row: ${firstDifferingRow(arm, other)}`);
  }
});
