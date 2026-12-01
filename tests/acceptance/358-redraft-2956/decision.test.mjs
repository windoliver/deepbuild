import assert from 'node:assert/strict';
import test from 'node:test';
import { references } from '../../../scripts/benchmark.mjs';
import {
  BUDGET_MS, NODES, RUNS, countNodes, gpuiShellBenchmarkTree, judgeRuns, median, nanosToMs, p99, readDecisionRow,
  readRecord, shapeOf, statedMedianMs, statedWorstP99Ms, verdictOfDecision,
} from './bench.mjs';

const perRunP99Ms = (record) => record.cost.runs.map((run) => nanosToMs(p99(run.totalNs)));

test('#358.b02d1647 the spike record holds five runs of gpui-shell\'s 443-node benchmark tree, timed across the process boundary with the JIT off', () => {
  const { cost } = readRecord();
  assert.ok(cost, 'the record has no cost');
  assert.equal(cost.runs?.length, RUNS, `the record holds ${cost.runs?.length} runs, not ${RUNS}`);
  cost.runs.forEach((run, index) => {
    assert.ok(Number.isInteger(run.warmup) && run.warmup > 0, `run ${index} took no warm-up before its timed updates`);
    assert.ok(run.totalNs?.length >= 100, `run ${index} times ${run.totalNs?.length} updates, too few for a P99`);
    assert.equal(run.scriptNs?.length, run.totalNs.length, `run ${index}'s script and total timings disagree in count`);
    run.totalNs.forEach((total, update) => {
      assert.ok(Number.isFinite(total) && total > 0, `run ${index} update ${update} has no total time`);
      assert.ok(total >= run.scriptNs[update], `run ${index} update ${update} totals ${total} ns, under its script's ${run.scriptNs[update]} ns`);
    });
  });
  assert.equal(countNodes(cost.tree), NODES, `the recorded tree has ${countNodes(cost.tree)} nodes, not ${NODES}`);
  assert.deepEqual(shapeOf(cost.tree), gpuiShellBenchmarkTree(), 'the recorded tree is not gpui-shell\'s 40 by 5 benchmark grid with its Refresh button');
  assert.deepEqual(
    { nativeEnabled: cost.jit?.nativeEnabled, installed: cost.jit?.installed, nativeEntries: cost.jit?.nativeEntries },
    { nativeEnabled: false, installed: 0, nativeEntries: 0 },
    'the recorded host ran with the JIT on or compiled native code',
  );
  assert.ok(Number.isInteger(cost.hostPid) && Number.isInteger(cost.appPid), 'the record names no host and app processes');
  assert.notEqual(cost.hostPid, cost.appPid, 'the recorded host ran in the app\'s own process');
});

test('#358.b02d1647 the spike record ran on a reference Mac on mains, with Low Power Mode off and the thermal state nominal', () => {
  const { machine } = readRecord();
  const reference = references.find(({ model, chip, memoryBytes }) => machine?.model === model && machine?.chip === chip && machine?.memoryBytes === memoryBytes);
  assert.ok(reference, `the record ran on ${JSON.stringify([machine?.model, machine?.chip, machine?.memoryBytes])}, none of the reference Macs ${references.map(({ name }) => name).join(', ')}`);
  assert.equal(machine.power, 'ac', `the record ran on ${machine.power} power, not mains`);
  assert.equal(machine.lowPowerMode, false, 'the record ran with Low Power Mode on or unread');
  assert.equal(machine.thermalState, 'nominal', `the record ran at thermal state ${machine.thermalState}`);
  assert.ok(typeof machine.macosBuild === 'string' && machine.macosBuild.length > 0, 'the record names no macOS build');
});

test('#358.b02d1647 the decision states the worst P99 per update its record\'s runs give for the 443-node benchmark with the JIT off, and the median beside it', () => {
  const row = readDecisionRow();
  assert.ok(row, 'docs/technical-design.md has no decision row "Where agent-built panels run"');
  const { decision } = row;
  assert.match(decision, /443-node/, 'the decision names no 443-node benchmark');
  assert.match(decision, /gpui-shell/, 'the decision does not say whose benchmark it ran');
  assert.match(decision, /JIT off/i, 'the decision does not say the JIT was off');
  assert.match(decision, /\b4 ms\b/, 'the decision names no 4 ms budget');
  assert.match(decision, /per update/i, 'the decision does not say the cost is per update');
  const record = readRecord();
  const worst = Math.max(...perRunP99Ms(record));
  assert.ok(Math.abs(record.cost.worstP99Ms - worst) < 1e-6, `the record says ${record.cost.worstP99Ms} ms at worst P99, its runs give ${worst} ms`);
  const stated = statedWorstP99Ms(decision);
  assert.notEqual(stated, null, 'the decision states no cost at P99');
  assert.ok(Math.abs(stated - worst) <= 0.005 + 1e-9, `the decision states ${stated} ms at worst P99, its record's runs give ${worst.toFixed(3)} ms`);
  const statedMedian = statedMedianMs(decision);
  if (statedMedian !== null) {
    const pooled = nanosToMs(median(record.cost.runs.flatMap((run) => run.totalNs)));
    assert.ok(Math.abs(statedMedian - pooled) <= 0.01, `the decision states a median near ${statedMedian} ms, its record's runs give ${pooled.toFixed(3)} ms`);
  }
});

test('#358.b02d1647 the decision keeps the panel host only when all five runs fit the 4 ms per-update budget, and names a miss otherwise', () => {
  const record = readRecord();
  const runs = perRunP99Ms(record);
  const judged = judgeRuns(runs, BUDGET_MS);
  const { decision, revisit } = readDecisionRow() ?? {};
  assert.ok(decision, 'docs/technical-design.md has no decision row "Where agent-built panels run"');
  const said = verdictOfDecision(decision);
  const readings = runs.map((run) => run.toFixed(3)).join(', ');
  assert.notEqual(judged, 'INCONCLUSIVE', `the record's five P99s (${readings} ms) decide neither way against ${BUDGET_MS} ms, so no decision can rest on them`);
  assert.equal(record.cost.fits, judged === 'PASS', `the record says fits is ${record.cost.fits}, its five P99s (${readings} ms) against ${BUDGET_MS} ms say ${judged}`);
  assert.equal(said, judged === 'PASS' ? 'fits' : 'misses', `the five P99s (${readings} ms) ${judged === 'PASS' ? 'fit' : 'miss'} the ${BUDGET_MS} ms budget, and the decision reads ${said}`);
  assert.match(revisit ?? '', /budget/i, 'the decision row names no budget miss to revisit it on');
});
