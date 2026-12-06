import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fingerprint, idleMark, idleSince, judgeLimit } from '../../../scripts/benchmark.mjs';
import { AC7, BENCH_NODES, BENCH_PANEL } from '../3233/helpers.ts';
import { nodeCount, rulesMs, rulesProblems } from '../3233/judges.ts';
import { runJson, runtimeBinary } from './helpers.mjs';

const LIMIT_MS = 1;
const RUNS = 5;
const UPDATES = 100;
const WARMUP = 64;

function bench(planted) {
  const dir = mkdtempSync(join(tmpdir(), 'deep-3233r-bench-'));
  writeFileSync(join(dir, 'main.js'), BENCH_PANEL);
  const out = join(dir, 'bench.json');
  const argv = [runtimeBinary(), 'bench', '--panel', dir, '--panels', '1', '--warmup', String(WARMUP), '--updates', String(UPDATES), '--rules', '--out', out, ...(planted ? ['--planted', planted] : [])];
  const ran = runJson(argv, out);
  if (ran.status !== 0 || !ran.output) assert.fail(`BLOCKED: deep-panel-runtime bench --rules wrote no report (exit ${ran.status}): ${ran.stderr.slice(-600)}`);
  return ran.output;
}

test(`AC7 ${AC7} deep-panel-runtime bench --rules reports the three rules' time on each of the 500-node panel's updates`, () => {
  const report = bench();
  assert.equal(nodeCount(report.tree), BENCH_NODES, `the update is a tree of ${BENCH_NODES} nodes`);
  assert.deepEqual(rulesProblems([report], UPDATES), []);
});

test(`AC7 ${AC7} planted: a bench that reports no rules time fails as unknown, never 0`, () => {
  const report = bench('rules-unreported');
  assert.match(rulesProblems([report], UPDATES).join('\n'), /no rulesNs|never 0/);
});

test(`AC7 ${AC7} on a reference Mac, the three rules add under 1 ms to the check of a 500-node update`, () => {
  const readings = [];
  const loads = [];
  const idle = [];
  for (let run = 0; run < RUNS; run += 1) {
    const start = loadavg()[0];
    const mark = idleMark();
    const report = bench();
    idle.push(idleSince(mark));
    loads.push({ start, end: loadavg()[0] });
    assert.equal(nodeCount(report.tree), BENCH_NODES);
    readings.push(...rulesMs([report], UPDATES));
  }
  const machine = fingerprint();
  const result = judgeLimit({ limit: LIMIT_MS, runs: readings, fingerprint: machine, loads, idle });
  const shown = `the three rules on a ${BENCH_NODES}-node update, each run's slowest of ${UPDATES} (ms): ${readings.map((reading) => reading.toFixed(4)).join(', ')} against ${LIMIT_MS}, load ${loads.map((load) => `${load.start.toFixed(1)}/${load.end.toFixed(1)}`).join(', ')}, on ${machine.model}: ${result.status}${result.reason ? ` (${result.reason})` : ''}`;
  console.log(`AC7 ${shown}`);
  assert.notEqual(result.status, 'FAIL', `FAIL ${shown}`);
  if (result.status !== 'PASS') assert.fail(`${result.status === 'BLOCKED' ? 'BLOCKED' : 'INCONCLUSIVE'}: ${shown}`);
});
