import assert from 'node:assert/strict';
import { loadavg } from 'node:os';
import test from 'node:test';
import { fingerprint, judgeLimit } from '../../../scripts/benchmark.mjs';
import {
  BUDGET_MS, RUNS, UPDATES, gridPanelSource, nanosToMs, p99, readDecisionRow, removePanel, runBench, verdictOfDecision,
  writePanel,
} from './bench.mjs';

test('#358.b02d1647 on a reference Mac the real panel host\'s 443-node update meets the 4 ms budget exactly when the decision says it does', (t) => {
  const { decision } = readDecisionRow() ?? {};
  assert.ok(decision, 'docs/technical-design.md has no decision row "Where agent-built panels run"');
  const said = verdictOfDecision(decision);
  assert.notEqual(said, 'silent', 'the decision neither keeps the panel host nor names a miss of the 4 ms budget');
  const panel = writePanel('grid', gridPanelSource());
  t.after(() => removePanel(panel));
  const runs = [];
  const loads = [];
  for (let run = 0; run < RUNS; run++) {
    const start = loadavg()[0];
    const report = runBench(panel, { runs: 1, updates: UPDATES });
    loads.push({ start, end: loadavg()[0] });
    runs.push(nanosToMs(p99(report.runs[0].totalNs)));
  }
  const machine = fingerprint();
  const result = judgeLimit({ limit: BUDGET_MS, runs, fingerprint: machine, loads });
  t.diagnostic(`P99 per run ${runs.map((run) => run.toFixed(3)).join(', ')} ms on ${machine.model} (${machine.chip}, macOS ${machine.macosBuild}), power ${machine.power}, Low Power Mode ${machine.lowPowerMode}, thermal ${machine.thermalState}, loads ${JSON.stringify(loads)}: ${result.status}`);
  if (result.status === 'BLOCKED') assert.fail(`BLOCKED: ${result.reason}`);
  if (result.status === 'INCONCLUSIVE') return t.skip(`INCONCLUSIVE: ${result.reason}; this is not a pass`);
  assert.equal(
    said,
    result.status === 'PASS' ? 'fits' : 'misses',
    `the real panel host's five P99s (${runs.map((run) => run.toFixed(3)).join(', ')} ms) ${result.status === 'PASS' ? 'fit' : 'miss'} the ${BUDGET_MS} ms budget on ${machine.model}, and the decision reads ${said}`,
  );
});
