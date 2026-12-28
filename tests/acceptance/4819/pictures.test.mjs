import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { REPO, buildDeepGpu, callDeepGpu, mergeBase, movedTargets, passRowFor, requireMetal } from './helpers.mjs';

function movedWithTheirPasses() {
  const moved = [...new Set(movedTargets(mergeBase()))];
  assert.ok(moved.length > 0, 'at least one of the twelve targets moved from four 32-bit floats; with none moved there is nothing to judge, and nothing unjudged passes');
  const rows = moved.map((file) => ({ file, row: passRowFor(file) }));
  const missing = rows.filter((r) => !r.row).map((r) => r.file);
  assert.deepEqual(missing, [], 'each moved target\'s file has its pass\'s row in crates/deep-gpu-layer/fixtures/passes.json');
  return rows;
}

test('each target moved to 16-bit floats keeps its pass\'s fixture pictures within tolerance', () => {
  const rows = movedWithTheirPasses();
  requireMetal();
  const target = mkdtempSync(join(tmpdir(), 'deep-4819-target-'));
  try {
    const bin = buildDeepGpu(REPO, target);
    const replies = callDeepGpu(bin, rows.map(({ row }) => ({ call: 'pass_fixture', pass: row.pass })));
    const off = replies.filter((r) => r.result !== 'PASS' || r.fixture_ran !== true).map((r) => `${r.pass}: ${r.result}, outliers ${r.outliers}, worst ${JSON.stringify(r.worst?.slice(0, 2))}`);
    assert.deepEqual(off, [], 'every moved target\'s pass fixture reads PASS within its tolerance');
  } finally { rmSync(target, { recursive: true, force: true }); }
});

test('each moved target\'s pass fixture fails its planted twin', () => {
  const rows = movedWithTheirPasses();
  requireMetal();
  const target = mkdtempSync(join(tmpdir(), 'deep-4819-target-'));
  try {
    const bin = buildDeepGpu(REPO, target);
    for (const { row } of rows) {
      const [reply] = callDeepGpu(bin, [{ call: 'pass_fixture', pass: row.pass }], row.twin);
      assert.equal(reply.result, 'FAIL', `pass ${row.pass} under --planted ${row.twin} reads FAIL: ${JSON.stringify(reply).slice(0, 1500)}`);
    }
  } finally { rmSync(target, { recursive: true, force: true }); }
});
