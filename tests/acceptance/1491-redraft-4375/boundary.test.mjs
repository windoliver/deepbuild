import assert from 'node:assert/strict';
import test from 'node:test';
import { grid443, removePanel, runBench } from './harness.mjs';

const WRITES = 1000;

function opsAreSmall(report) {
  const { opBytes } = report.writes;
  assert.equal(opBytes.length, WRITES, `panel-bench recorded ${opBytes.length} ops for ${WRITES} writes`);
  assert.ok(Number.isInteger(report.treeBytes) && report.treeBytes > 0, `panel-bench recorded no treeBytes: ${report.treeBytes}`);
  const largest = Math.max(...opBytes);
  assert.ok(largest * 10 <= report.treeBytes, `an update from the runtime to the app carried ${largest} bytes against the full tree's ${report.treeBytes} bytes`);
}

test('#1491.019ece70 each write reaches the app as one op under a tenth of the full panel.tree@1 tree\'s bytes', { timeout: 600_000 }, (t) => {
  const panel = grid443();
  t.after(() => removePanel(panel));
  opsAreSmall(runBench(panel, { writes: WRITES }));
});

test('#1491.019ece70 a planted runtime that sends the whole tree on a write fails, naming the bytes', { timeout: 600_000 }, (t) => {
  const panel = grid443();
  t.after(() => removePanel(panel));
  assert.throws(() => opsAreSmall(runBench(panel, { writes: WRITES, planted: 'sends_whole_tree' })), /carried \d+ bytes against the full tree's \d+ bytes/);
});
