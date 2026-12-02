import assert from 'node:assert/strict';
import test from 'node:test';
import { binaries, grid443, hostPlanting, removePanel, runBench } from './harness.mjs';

const WRITES = 1000;

function opLinesAreSmall(report) {
  const { opBytes } = report.writes;
  assert.equal(opBytes.length, WRITES, `panel-bench recorded ${opBytes.length} op lines for ${WRITES} writes`);
  assert.ok(Number.isInteger(report.treeBytes) && report.treeBytes > 0, `panel-bench recorded no treeBytes: ${report.treeBytes}`);
  const largest = Math.max(...opBytes);
  assert.ok(largest * 10 <= report.treeBytes, `an update across the process boundary carried ${largest} bytes against the full tree's ${report.treeBytes} bytes`);
}

test('#1491.019ece70 each write crosses the process boundary as one op line under a tenth of the full tree\'s bytes', { timeout: 600_000 }, (t) => {
  const panel = grid443();
  t.after(() => removePanel(panel));
  opLinesAreSmall(runBench(binaries(), panel, { writes: WRITES }));
});

test('#1491.019ece70 a planted host that sends the whole tree on a write fails, naming the bytes', { timeout: 600_000 }, (t) => {
  const panel = grid443();
  t.after(() => removePanel(panel));
  const { app, host } = binaries();
  assert.throws(() => opLinesAreSmall(runBench({ app, host: hostPlanting(host, 'sends_whole_tree') }, panel, { writes: WRITES })), /carried \d+ bytes against the full tree's \d+ bytes/);
});
