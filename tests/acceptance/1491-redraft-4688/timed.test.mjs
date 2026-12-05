import { CORES, PINNED_LOAD } from './pin-load.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  binaries, bench, boundKeys, frameFindings, judge, ms, opFindings, p99, plantedHost, shown, timedRuns, writePanel,
} from './helpers.mjs';

const BOUNDARY_LIMIT_MS = 0.2;
const FULL_TREE_MS = 2.1;
const FRAME_LIMIT_MS = 4;
const WRITES = { 443: 1000, 4096: 500 };
const PLANT_WRITES = 40;

function decide(t, what, limit, timed) {
  assert.ok(
    timed.loads.every(({ start, end }) => start > CORES && end > CORES),
    `the one-minute load the judge reads was not pinned above the ${CORES} cores: ${JSON.stringify(timed.loads)}`,
  );
  const { verdict, machine, fit, idleKept } = judge(limit, timed);
  t.diagnostic(`${what}: runs ${timed.runs.map((run) => run.toFixed(4)).join(', ')} ms against ${limit} ms; idle ${JSON.stringify(timed.idle)} thousandths of a core; load pinned at ${PINNED_LOAD} on ${CORES} cores; ${machine?.model} (${machine?.chip}, macOS ${machine?.macosBuild}), power ${machine?.power}, Low Power Mode ${machine?.lowPowerMode}, thermal ${machine?.thermalState}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`);
  return { verdict, machine, fit, idleKept };
}

test(
  '#1491.019ece70 the update across the process boundary has p99 at most 0.2 ms over five runs of 1,000 writes to one bound text in a 443-node panel, each write one {key, prop, value} line, beside the full tree\'s update',
  // deadline: a hung build, app or host ends this test inside the lane's 20 minutes
  { timeout: 900_000 },
  (t) => {
    const bins = binaries();
    const panel = writePanel(t, 443);
    const timed = timedRuns(bins, panel, { writes: WRITES[443], updates: 200 }, (report) => ms(p99(report.writes.boundaryNs)));
    timed.reports.forEach((report, run) => {
      assert.equal(report.nodes, 443, `run ${run + 1}: the app holds a panel of ${report.nodes} nodes, not 443`);
      const keys = boundKeys(report.tree);
      assert.equal(keys.length, 1, `run ${run + 1}: the tree holds ${keys.length} texts showing the signal, not one: ${JSON.stringify(keys)}`);
      const found = opFindings(report, WRITES[443], keys[0]);
      assert.deepEqual(found, [], `run ${run + 1}: the real host's writes are not one op line each: ${shown(found)}`);
    });
    const full = timed.reports.map((report) => ms(p99(report.runs[0].totalNs)));
    t.diagnostic(`the full tree's update, invalidation to a tree the app holds, p99 per run ${full.map((run) => run.toFixed(4)).join(', ')} ms, against the issue's ${FULL_TREE_MS} ms; full tree line ${timed.reports[0].treeBytes} bytes, one op line ${timed.reports[0].writes.opBytes[0]} bytes`);
    const { verdict, machine, fit, idleKept } = decide(t, 'the update across the process boundary, p99 per run', BOUNDARY_LIMIT_MS, timed);
    assert.notEqual(verdict.status, 'FAIL', `the update across the process boundary misses ${BOUNDARY_LIMIT_MS} ms at p99 on ${machine?.model}: ${verdict.reason}`);
    assert.notEqual(verdict.status, 'BLOCKED', `BLOCKED: ${verdict.reason}`);
    if (verdict.status === 'INCONCLUSIVE' && fit && idleKept) {
      assert.equal(verdict.status, 'PASS', `on ${machine.model}, a fit reference Mac, every run left a core or more idle (${JSON.stringify(timed.idle)}), and the judge still read INCONCLUSIVE beside a load pinned at ${PINNED_LOAD} on ${CORES} cores: ${verdict.reason}`);
    }
    if (verdict.status === 'INCONCLUSIVE') t.skip(`INCONCLUSIVE: ${verdict.reason}`);
  },
);

test(
  '#1491.019ece70 a planted host that sends the whole tree with each write fails the one-line check, naming the bytes',
  // deadline: a hung build, app or host ends this test inside the lane's 20 minutes
  { timeout: 900_000 },
  (t) => {
    const bins = binaries();
    const panel = writePanel(t, 443);
    const host = plantedHost(t, bins.host, 'sends_whole_tree');
    const report = bench({ app: bins.app, host }, panel, { writes: PLANT_WRITES });
    const keys = boundKeys(report.tree);
    assert.equal(keys.length, 1, `the tree holds ${keys.length} texts showing the signal, not one: ${JSON.stringify(keys)}`);
    const found = opFindings(report, PLANT_WRITES, keys[0]);
    t.diagnostic(`the planted host: ${shown(found)}`);
    assert.ok(found.length > 0, `a host that sends the whole tree (${report.treeBytes} bytes) with each write passed the one-line check: its op lines were ${JSON.stringify(report.writes?.opBytes?.slice(0, 5))} bytes`);
    assert.ok(found.some((finding) => /^write \d+ sent \d+ bytes across the boundary/.test(finding)), `the check on a host that sends the whole tree names no write's bytes: ${shown(found)}`);
  },
);

function frameBudget(t, nodes) {
  const bins = binaries();
  const panel = writePanel(t, nodes);
  const timed = timedRuns(bins, panel, { writes: WRITES[nodes] }, (report) => ms(p99(report.writes.frames.map((frame) => frame.frameNs))));
  timed.reports.forEach((report, run) => {
    assert.equal(report.nodes, nodes, `run ${run + 1}: the app holds a panel of ${report.nodes} nodes, not ${nodes}`);
    const found = frameFindings(report, WRITES[nodes]);
    assert.deepEqual(found, [], `run ${run + 1} at ${nodes} nodes: ${shown(found)}`);
  });
  const first = timed.reports[0].writes;
  t.diagnostic(`${nodes} nodes, run 1: boundary p99 ${ms(p99(first.boundaryNs)).toFixed(4)} ms; views rendered per frame ${[...new Set(first.frames.map((frame) => frame.viewsRendered))].join('/')}, elements built per frame ${Math.min(...first.frames.map((frame) => frame.elementsBuilt))} to ${Math.max(...first.frames.map((frame) => frame.elementsBuilt))}, CPU p99 ${ms(p99(first.frames.map((frame) => frame.cpuNs))).toFixed(4)} ms`);
  return { timed, ...decide(t, `the app's frame after one op at ${nodes} nodes, p99 per run`, FRAME_LIMIT_MS, timed) };
}

test(
  '#1491.c612e22c the app\'s frame after one op fits the 4 ms update budget at 443 nodes, with views rendered and elements built in the record beside the boundary time',
  // deadline: a hung build, app or host ends this test inside the lane's 20 minutes
  { timeout: 900_000 },
  (t) => {
    const { timed, verdict, machine, fit, idleKept } = frameBudget(t, 443);
    assert.notEqual(verdict.status, 'FAIL', `the app's frame after one op misses the ${FRAME_LIMIT_MS} ms update budget at 443 nodes on ${machine?.model}: ${verdict.reason}`);
    assert.notEqual(verdict.status, 'BLOCKED', `BLOCKED: ${verdict.reason}`);
    if (verdict.status === 'INCONCLUSIVE' && fit && idleKept) {
      assert.equal(verdict.status, 'PASS', `on ${machine.model}, a fit reference Mac, every run left a core or more idle (${JSON.stringify(timed.idle)}), and the judge still read INCONCLUSIVE beside a load pinned at ${PINNED_LOAD} on ${CORES} cores: ${verdict.reason}`);
    }
    if (verdict.status === 'INCONCLUSIVE') t.skip(`INCONCLUSIVE: ${verdict.reason}`);
  },
);

test(
  '#1491.c612e22c the app\'s frame after one op fits the 4 ms update budget at 4,096 nodes, with views rendered and elements built in the record beside the boundary time',
  // deadline: a hung build, app or host ends this test inside the lane's 20 minutes
  { timeout: 900_000 },
  (t) => {
    const { timed, verdict, machine, fit, idleKept } = frameBudget(t, 4096);
    assert.notEqual(verdict.status, 'FAIL', `the app's frame after one op misses the ${FRAME_LIMIT_MS} ms update budget at 4,096 nodes on ${machine?.model}: ${verdict.reason}`);
    assert.notEqual(verdict.status, 'BLOCKED', `BLOCKED: ${verdict.reason}`);
    if (verdict.status === 'INCONCLUSIVE' && fit && idleKept) {
      assert.equal(verdict.status, 'PASS', `on ${machine.model}, a fit reference Mac, every run left a core or more idle (${JSON.stringify(timed.idle)}), and the judge still read INCONCLUSIVE beside a load pinned at ${PINNED_LOAD} on ${CORES} cores: ${verdict.reason}`);
    }
    if (verdict.status === 'INCONCLUSIVE') t.skip(`INCONCLUSIVE: ${verdict.reason}`);
  },
);

test(
  '#1491.c612e22c a planted app that rebuilds the panel\'s native tree on an op fails, naming the node count, at 443 nodes and at 4,096',
  // deadline: a hung build, app or host ends this test inside the lane's 20 minutes
  { timeout: 900_000 },
  (t) => {
    const bins = binaries();
    for (const nodes of [443, 4096]) {
      const panel = writePanel(t, nodes);
      const report = bench(bins, panel, { writes: PLANT_WRITES, planted: 'rebuilds_native_tree' });
      assert.equal(report.nodes, nodes, `the planted app holds a panel of ${report.nodes} nodes, not ${nodes}`);
      const found = frameFindings(report, PLANT_WRITES);
      t.diagnostic(`the planted app at ${nodes} nodes: ${shown(found)}`);
      assert.ok(found.length > 0, `an app that rebuilds the panel's native tree on each op passed at ${nodes} nodes: elements built per frame ${JSON.stringify(report.writes?.frames?.slice(0, 5).map((frame) => frame.elementsBuilt))}`);
      assert.ok(found.some((finding) => finding.includes(`native tree of ${nodes} nodes`)), `the check on an app that rebuilds the native tree names no node count of ${nodes}: ${shown(found)}`);
    }
  },
);
