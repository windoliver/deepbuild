import assert from 'node:assert/strict';
import test from 'node:test';
import {
  NODES, countNodes, gpuiShellBenchmarkTree, gridPanelSource, median, nanosToMs, onePanelSource, removePanel, runBench,
  shapeOf, writePanel,
} from './bench.mjs';

test('#358.b02d1647 the real panel host sends gpui-shell\'s 443-node benchmark tree to the app from its own process, with the JIT off', (t) => {
  const panel = writePanel('grid', gridPanelSource());
  t.after(() => removePanel(panel));
  const report = runBench(panel, { runs: 1, updates: 50 });
  assert.equal(countNodes(report.tree), NODES, `the app holds a tree of ${countNodes(report.tree)} nodes, not ${NODES}`);
  assert.deepEqual(shapeOf(report.tree), gpuiShellBenchmarkTree(), 'the app holds a tree that is not gpui-shell\'s 40 by 5 benchmark grid with its Refresh button');
  assert.deepEqual(
    { nativeEnabled: report.jit?.nativeEnabled, installed: report.jit?.installed, nativeEntries: report.jit?.nativeEntries },
    { nativeEnabled: false, installed: 0, nativeEntries: 0 },
    'the panel host ran the benchmark with the JIT on or compiled native code',
  );
  assert.ok(Number.isInteger(report.hostPid) && report.hostPid > 0, 'the bench names no panel host process');
  assert.notEqual(report.hostPid, report.appPid, 'the benchmark ran in the app\'s own process');
  assert.equal(report.runs?.[0]?.totalNs?.length, 50, 'the bench did not time each of its 50 updates');
});

test('#358.b02d1647 the benchmark\'s per-update cost moves with the panel\'s script: a render that spins 2 ms more reads at least 0.9 ms more', (t) => {
  const plain = writePanel('one', onePanelSource(0));
  const spinning = writePanel('spin', onePanelSource(2));
  t.after(() => [plain, spinning].forEach(removePanel));
  const read = (panel) => runBench(panel, { runs: 1, updates: 100 }).runs[0];
  const before = read(plain);
  const after = read(spinning);
  const scriptRise = nanosToMs(median(after.scriptNs) - median(before.scriptNs));
  const totalRise = nanosToMs(median(after.totalNs) - median(before.totalNs));
  t.diagnostic(`median script rise ${scriptRise.toFixed(3)} ms, median total rise ${totalRise.toFixed(3)} ms`);
  assert.ok(scriptRise >= 0.9, `a render spinning 2 ms more read ${scriptRise.toFixed(3)} ms more script time per update, not at least 0.9 ms`);
  assert.ok(totalRise >= 0.9, `a render spinning 2 ms more read ${totalRise.toFixed(3)} ms more per update, invalidation to tree, not at least 0.9 ms`);
});
