import assert from 'node:assert/strict';
import { loadavg } from 'node:os';
import test from 'node:test';
import { fingerprint, idleMark, idleSince, judgeLimit } from '../../../scripts/benchmark.mjs';
import { benchGrid, buildRuntime, GRID_NODES, p95Ms, writeGridPanel } from './runtime.mjs';

const UPDATE_P95_MS = 1.93;
const PEAK_RSS_PER_PANEL_BYTES = 4_000_000;
const MANY_PANELS = 9;

test('AC2 #4375.520d20a5: on the reference Mac the 443-node panel updates to its typed tree at or under 1.93 ms p95, and each panel adds at most 4 MB of peak RSS', { timeout: 1_800_000 }, (t) => {
  if (process.platform !== 'darwin') {
    t.skip(`INCONCLUSIVE: the reference Mac is a Mac, and this is ${process.platform}`);
    return;
  }
  const executable = buildRuntime();
  const panel = writeGridPanel();
  assert.equal(benchGrid(executable, panel, 1).report.nodes, GRID_NODES, 'the benchmark panel is #358\'s 443-node grid');
  const updates = [], perPanel = [], loads = [], idle = [];
  for (let run = 0; run < 5; run += 1) {
    const start = loadavg()[0];
    const mark = idleMark();
    const one = benchGrid(executable, panel, 1);
    const many = benchGrid(executable, panel, MANY_PANELS);
    idle.push(idleSince(mark));
    loads.push({ start, end: loadavg()[0] });
    assert.equal(one.report.nodes, GRID_NODES, `run ${run + 1}'s typed tree holds every node of the grid`);
    updates.push(p95Ms(one.report.updateNs));
    perPanel.push((many.peakBytes - one.peakBytes) / (MANY_PANELS - 1));
  }
  const machine = fingerprint();
  const verdicts = [
    { measured: 'invalidation-to-typed-tree p95 in ms', ...judgeLimit({ limit: UPDATE_P95_MS, runs: updates, fingerprint: machine, loads, idle }) },
    { measured: 'peak RSS each panel adds in bytes', ...judgeLimit({ limit: PEAK_RSS_PER_PANEL_BYTES, runs: perPanel, fingerprint: machine, loads, idle }) },
  ];
  const said = JSON.stringify({ verdicts, loads, idle, machine });
  assert.deepEqual(verdicts.filter(({ status }) => status === 'FAIL' || status === 'BLOCKED').map(({ measured }) => measured), [], `a panel's update or memory is over its budget: ${said}`);
  if (verdicts.some(({ status }) => status !== 'PASS')) t.skip(`INCONCLUSIVE: ${said}`);
});
