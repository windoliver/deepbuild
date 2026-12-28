import assert from 'node:assert/strict';
import test from 'node:test';
import { binaries, grid443, grid4096, removePanel, runBench } from './harness.mjs';

const WRITES = 200;

function framesAreIncremental(report, nodes) {
  const { frames, boundaryNs } = report.writes;
  assert.equal(frames.length, WRITES, `panel-bench recorded ${frames.length} app frames for ${WRITES} writes`);
  assert.equal(boundaryNs.length, WRITES, `panel-bench recorded ${boundaryNs.length} boundary times beside ${WRITES} frames`);
  for (const [index, frame] of frames.entries()) {
    for (const field of ['viewsRendered', 'elementsBuilt', 'cpuNs', 'frameNs']) {
      assert.ok(Number.isFinite(frame[field]) && frame[field] >= 0, `frame ${index} of the ${nodes}-node panel has no ${field}: ${JSON.stringify(frame)}`);
    }
    assert.ok(frame.viewsRendered >= 1, `frame ${index} of the ${nodes}-node panel rendered no view, so the op was never drawn`);
    assert.ok(frame.elementsBuilt < nodes / 2, `the app's frame after one op on the ${nodes}-node panel built ${frame.elementsBuilt} elements, the panel's native tree of ${nodes} nodes rebuilt`);
  }
}

for (const [nodes, make] of [[443, grid443], [4096, grid4096]]) {
  test(`#1491.2b20f648 the app's frame after one op at ${nodes} nodes records views rendered and elements built beside the boundary time, and builds no native tree`, { timeout: 900_000 }, (t) => {
    const panel = make();
    t.after(() => removePanel(panel));
    assert.equal(panel.nodes, nodes);
    const report = runBench(binaries(), panel, { writes: WRITES });
    assert.equal(report.nodes, nodes, `panel-bench counted ${report.nodes} nodes in the panel, not ${nodes}`);
    framesAreIncremental(report, nodes);
  });

  test(`#1491.2b20f648 a planted app that rebuilds the panel's native tree on an op fails at ${nodes} nodes, naming the node count`, { timeout: 900_000 }, (t) => {
    const panel = make();
    t.after(() => removePanel(panel));
    const report = runBench(binaries(), panel, { writes: WRITES, planted: 'rebuilds_native_tree' });
    assert.throws(() => framesAreIncremental(report, nodes), new RegExp(`the panel's native tree of ${nodes} nodes rebuilt`));
  });
}
