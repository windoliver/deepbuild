import assert from 'node:assert/strict';
import test from 'node:test';
import { fingerprint, judgeLimit } from '../../../scripts/benchmark.mjs';
import { binaries, fiveRuns, grid443, grid4096, p99, readRecord, removePanel, runBench } from './harness.mjs';

const BOUNDARY_MS = 0.2;
const BUDGET_MS = 4;

function judged(t, what, limit, runs, loads) {
  const machine = fingerprint();
  const result = judgeLimit({ limit, runs, fingerprint: machine, loads });
  t.diagnostic(`${what} per run ${runs.map((run) => run.toFixed(4)).join(', ')} ms against ${limit} ms on ${machine.model} (${machine.chip}, macOS ${machine.macosBuild}), power ${machine.power}, Low Power Mode ${machine.lowPowerMode}, thermal ${machine.thermalState}, loads ${JSON.stringify(loads)}: ${result.status}`);
  if (result.status === 'BLOCKED') assert.fail(`BLOCKED: ${result.reason}`);
  if (result.status === 'INCONCLUSIVE') return t.skip(`INCONCLUSIVE: ${result.reason}; this is not a pass`);
  assert.equal(result.status, 'PASS', `${what} ${runs.map((run) => run.toFixed(4)).join(', ')} ms miss ${limit} ms: ${result.reason}`);
}

test('#1491.019ece70 on a reference Mac the update across the process boundary has p99 at most 0.2 ms, against the full tree\'s 2.10 ms', { timeout: 1_800_000 }, (t) => {
  const panel = grid443();
  t.after(() => removePanel(panel));
  const bins = binaries();
  const { runs, loads } = fiveRuns(() => p99(runBench(bins, panel, { writes: 1000 }).writes.boundaryNs) / 1e6);
  judged(t, `the 443-node boundary p99 (the full tree's was ${readRecord().worstP99Ms} ms)`, BOUNDARY_MS, runs, loads);
});

for (const [nodes, make] of [[443, grid443], [4096, grid4096]]) {
  test(`#1491.2b20f648 on a reference Mac the app's frame after one op fits the 4 ms update budget at ${nodes} nodes`, { timeout: 1_800_000 }, (t) => {
    const panel = make();
    t.after(() => removePanel(panel));
    const bins = binaries();
    const { runs, loads } = fiveRuns(() => {
      const { writes } = runBench(bins, panel, { writes: 200 });
      return p99(writes.frames.map((frame, index) => frame.frameNs + writes.boundaryNs[index])) / 1e6;
    });
    judged(t, `the ${nodes}-node p99 of boundary plus app frame`, BUDGET_MS, runs, loads);
  });
}
