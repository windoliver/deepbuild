import assert from 'node:assert/strict';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fingerprint, judgeLimit, references, validateBudgets } from '../../../scripts/benchmark.mjs';
import { budgetsText } from '../../../scripts/budget-tasks.mjs';
import { ENTRIES, ID, PER_RUN, REPO, ROWS, deepShow, runOnce } from './scene.mjs';

const CORES = os.cpus().length;
const PLANTED = CORES * 4 + 0.5;
os.loadavg = () => [PLANTED, PLANTED, PLANTED];
syncBuiltinESMExports();

const LIMIT_MS = 1;
const RUNS = 5;

function record() {
  const budgets = JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json')));
  const task = (budgets.tasks ?? []).find((t) => Array.isArray(t?.criteria) && t.criteria.includes(ID));
  assert.ok(task, `FAIL: no task of benchmarks/budgets.json names ${ID}, so the budget window never measures it against the merge base`);
  assert.doesNotThrow(() => validateBudgets(budgets, undefined), `FAIL: the perf lane's validator refuses benchmarks/budgets.json with the task ${task.id} that names ${ID}`);
  assert.ok(Array.isArray(task.command) && task.command.length > 0, `FAIL: the task ${task.id} that names ${ID} has no command to run against the merge base`);
  return task;
}

let taken;
function readings() {
  if (taken) return taken;
  const bin = deepShow();
  const warm = runOnce(bin);
  const runs = Array.from({ length: RUNS }, () => runOnce(bin));
  taken = { warm, runs, machine: fingerprint() };
  return taken;
}

function unfit(machine) {
  const why = [];
  const hardware = references.find((r) => r.model === machine?.model && r.chip === machine?.chip && r.memoryBytes === machine?.memoryBytes);
  if (!hardware) why.push(`not a reference Mac: model ${JSON.stringify(machine?.model ?? null)}, chip ${JSON.stringify(machine?.chip ?? null)}, memory ${JSON.stringify(machine?.memoryBytes ?? null)}`);
  if (machine?.power !== 'ac') why.push(`power ${JSON.stringify(machine?.power ?? null)}, not mains`);
  if (machine?.lowPowerMode !== false) why.push(`Low Power Mode ${JSON.stringify(machine?.lowPowerMode ?? null)}, not off`);
  if (machine?.thermalState !== 'nominal') why.push(`thermal state ${JSON.stringify(machine?.thermalState ?? null)}, not nominal`);
  if (!machine?.macosBuild) why.push('no macOS build read');
  return why;
}

function judged(t, clause, pick, each) {
  const task = record();
  const { warm, runs, machine } = readings();
  const problems = [warm, ...runs].flatMap((run, k) => run.problems.map((p) => `${k ? `run ${k}` : 'warm-up'}: ${p}`));
  assert.deepEqual(problems, [], `FAIL: the timed work is not the criterion's work:\n  ${problems.slice(0, 20).join('\n  ')}`);
  const values = runs.map(pick);
  const idle = runs.map((run) => run.idle);
  const loads = runs.map((run) => run.load);
  console.log(`${ID} ${clause}: task ${task.id}; machine ${JSON.stringify(machine)}; ${CORES} cores; one-minute load planted at ${PLANTED}`);
  runs.forEach((run, k) => console.log(`  run ${k + 1}: ${pick(run).toFixed(4)} ms (median of ${PER_RUN}: ${each(run).map((v) => v.toFixed(4)).join(', ')}), idle ${run.idle === null ? 'null' : `${run.idle} thousandths of a core`}, loads ${run.load.start} to ${run.load.end}, process ${run.ms.toFixed(0)} ms`));
  if (loads.some(({ start, end }) => !(start >= CORES && end >= CORES))) throw Error(`BLOCKED: the planted one-minute load did not reach the reader: ${JSON.stringify(loads)} on ${CORES} cores`);
  const why = unfit(machine);
  const short = idle.flatMap((cores, k) => (cores === null || !(cores >= 1000) ? [`run ${k + 1} left ${JSON.stringify(cores)} thousandths of a core idle`] : []));
  if (why.length || short.length) {
    t.skip(`INCONCLUSIVE: ${[...why, ...short].join('; ')}; readings ${values.map((v) => v.toFixed(4)).join(', ')} ms`);
    return;
  }
  const verdict = judgeLimit({ limit: LIMIT_MS, runs: values, fingerprint: machine, loads, idle });
  console.log(`  judgeLimit: ${JSON.stringify(verdict)}`);
  if (verdict.status === 'BLOCKED') throw Error(`BLOCKED: ${verdict.reason}`);
  if (verdict.status === 'INCONCLUSIVE') assert.fail(`FAIL: ${clause}: on a fit reference Mac with every run's idle at one core or more (${idle.join(', ')} thousandths) the judge read INCONCLUSIVE, so it read the planted load of ${PLANTED} on ${CORES} cores: ${verdict.reason}`);
  if (verdict.status === 'FAIL') assert.fail(`FAIL: ${clause}: ${verdict.reason}; runs ${values.map((v) => v.toFixed(4)).join(', ')} ms`);
  assert.equal(verdict.status, 'PASS', `FAIL: ${clause}: the judge read ${verdict.status}: ${verdict.reason ?? ''}`);
}

test("#164.cd0ad6e1 deriving the inputs of a track with 1000 control entries takes under 1 ms on the reference Mac, judged by judgeLimit on each run's idle cores", { timeout: 5_400_000 }, (t) => { // deadline: a release build of deep-show behind the build slot, then six deep-show processes
  judged(t, `deriving the inputs of ${ENTRIES} control entries`, (run) => run.derive, (run) => run.derives);
});

test("#164.cd0ad6e1 a chart of 1000 occurrence rows updates in under 1 ms when a row appears, at 1029f, on the reference Mac, judged by judgeLimit on each run's idle cores", { timeout: 5_400_000 }, (t) => { // deadline: as the first test, when it runs alone and takes the build and the runs itself
  judged(t, `the chart's update when its ${ROWS}th row appears`, (run) => run.chart, (run) => run.charts);
});
