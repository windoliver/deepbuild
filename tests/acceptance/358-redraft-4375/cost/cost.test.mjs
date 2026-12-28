import assert from 'node:assert/strict';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fingerprint, idleMark, idleSince, judgeLimit } from '../../../../scripts/benchmark.mjs';
import { COLUMNS, NODES, ROWS, gridPanel, spinningGridPanel, writePanel } from '../panels.mjs';
import { nodeCount, textsOf } from '../judge.mjs';
import { blocked, run, runtimeBinary, scratch, signedCopy } from '../runtime.mjs';

const COST = '#358.b02d1647';
const BUDGET_MS = 4;
const RUNS = 5;
const WARMUP = 64;
const UPDATES = 200;

const p99 = (samples) => [...samples].sort((a, b) => a - b)[Math.ceil((samples.length * 99) / 100) - 1];
const median = (samples) => [...samples].sort((a, b) => a - b)[Math.floor(samples.length / 2)];

async function bench(binary, panel, updates = UPDATES) {
  const out = join(scratch('bench'), 'bench.json');
  const result = await run([binary, 'bench', '--panel', panel, '--panels', '1', '--warmup', String(WARMUP), '--updates', String(updates), '--out', out], { out });
  assert.equal(result.status, 0, `deep-panel-runtime bench exited ${result.status}: ${result.stderr.slice(-800)}`);
  assert.ok(result.output, `bench wrote no JSON to --out: ${result.stderr.slice(-400)}`);
  assert.equal(result.output.updateNs?.length, updates, `bench timed ${result.output.updateNs?.length} updates, not ${updates}`);
  assert.ok(result.output.updateNs.every((ns) => Number.isFinite(ns) && ns > 0), 'an update time is zero or missing');
  const totalMs = result.output.updateNs.reduce((sum, ns) => sum + ns, 0) / 1e6;
  assert.ok(totalMs <= result.wallMs, `bench reports ${totalMs} ms of updates in a ${result.wallMs} ms run: its numbers aren't this run's`);
  return result.output;
}

function assertGrid(report) {
  assert.equal(nodeCount(report.tree), NODES, `the typed tree holds ${nodeCount(report.tree)} nodes, not ${NODES}`);
  assert.equal(report.nodes, NODES);
  const texts = new Set(textsOf(report.tree));
  for (let row = 0; row < ROWS; row += 1) for (let column = 0; column < COLUMNS; column += 1) assert.ok(texts.has(`${row}:${column}`), `cell ${row}:${column} is missing from the tree`);
  assert.ok(texts.has('Refresh'), 'the Refresh button is missing from the tree');
}

test(`${COST} the in-process runtime, signed with no JIT entitlement, updates the 443-node benchmark panel to a typed tree, five runs of 200 judged at P99 against the 4 ms budget`, async (t) => {
  const binary = signedCopy(runtimeBinary());
  const panel = writePanel(gridPanel());
  const runs = [], loads = [], idle = [];
  for (let k = 0; k < RUNS; k += 1) {
    const start = loadavg()[0];
    const mark = idleMark();
    const report = await bench(binary, panel);
    idle.push(idleSince(mark));
    loads.push({ start, end: loadavg()[0] });
    assertGrid(report);
    runs.push(p99(report.updateNs) / 1e6);
  }
  const machine = fingerprint();
  const result = judgeLimit({ limit: BUDGET_MS, runs, fingerprint: machine, loads, idle });
  t.diagnostic(`P99 per run ${runs.map((ms) => ms.toFixed(3)).join(', ')} ms on ${machine.model}, idle ${JSON.stringify(idle)}, loads ${JSON.stringify(loads)}: ${result.status}`);
  if (result.status === 'BLOCKED') blocked(result.reason);
  if (result.status === 'INCONCLUSIVE') return t.skip(`INCONCLUSIVE: ${result.reason}; this is not a pass`);
  assert.equal(result.status, 'PASS', `the 443-node update's P99s ${runs.map((ms) => ms.toFixed(3)).join(', ')} ms miss the ${BUDGET_MS} ms budget: ${result.reason}`);
});

test(`${COST} planted: a render that spins 2 ms more reads at least 0.9 ms more a median update, so the cost is the script's`, async () => {
  const binary = runtimeBinary();
  const plain = await bench(binary, writePanel(gridPanel()), 50);
  const spinning = await bench(binary, writePanel(spinningGridPanel(2)), 50);
  assertGrid(spinning);
  const extraMs = (median(spinning.updateNs) - median(plain.updateNs)) / 1e6;
  assert.ok(extraMs >= 0.9, `a render spinning 2 ms more reads only ${extraMs.toFixed(3)} ms more: the bench isn't timing the script`);
});
