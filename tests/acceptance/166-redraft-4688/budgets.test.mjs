import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpus } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { fingerprint, judgeLimit, references } from '../../../scripts/benchmark.mjs';
import { budgetsText } from '../../../scripts/budget-tasks.mjs';

const ID = '#166.198cb586';
const TASK = 'canvas-water';
const TARGETS = { lake_gpu_ms: 0.5, waves_vertex_ms: 0.1 };
const root = fileURLToPath(new URL('../../../', import.meta.url));
const preload = fileURLToPath(new URL('./fixtures/load.mjs', import.meta.url));
const cores = cpus().length;
const planted = 4 * cores + 8;

function unfit(machine) {
  const why = [];
  if (!references.some((reference) => ['model', 'chip', 'memoryBytes'].every((key) => machine?.[key] === reference[key])))
    why.push(`model ${machine?.model ?? null}, chip ${machine?.chip ?? null}, memory ${machine?.memoryBytes ?? null} bytes is none of ${references.map(({ name }) => name).join(', ')}`);
  if (machine?.power !== 'ac') why.push(`power is ${machine?.power ?? null}, not mains`);
  if (machine?.lowPowerMode !== false) why.push(`Low Power Mode is ${machine?.lowPowerMode ?? null}, not off`);
  if (machine?.thermalState !== 'nominal') why.push(`thermal state is ${machine?.thermalState ?? null}, not nominal`);
  if (!machine?.macosBuild) why.push('the macOS build is missing');
  return why;
}

function task() {
  const found = JSON.parse(budgetsText(join(root, 'benchmarks', 'budgets.json'))).tasks.find(({ id }) => id === TASK);
  if (!found) throw Error(`BLOCKED: benchmarks/budgets.json holds no task ${TASK}, the perf lane's run of ${ID}`);
  assert.deepEqual(found.targets, TARGETS, `FAIL: ${TASK}'s targets are ${JSON.stringify(found.targets)}, not the issue's ${JSON.stringify(TARGETS)}`);
  assert.ok(found.criteria?.includes(ID), `FAIL: ${TASK} names the criteria ${JSON.stringify(found.criteria ?? null)}, not ${ID}`);
  if (!Array.isArray(found.command) || found.command[0] !== 'node') throw Error(`BLOCKED: ${TASK}'s command ${JSON.stringify(found.command)} isn't a node script this test can run under the load stand-in`);
  return found;
}

function run() {
  const { command } = task();
  const env = { ...process.env, PLANT_166_LOAD: String(planted) };
  delete env.NODE_TEST_CONTEXT;
  console.log(`${ID}: running ${command.join(' ')} with the one-minute load planted at ${planted} on ${cores} cores`);
  // deadline: a cold release build of deep-gpu plus a warm-up run and five runs of four 300-frame 1080p stages take well under two hours
  const ran = spawnSync(process.execPath, ['--import', preload, ...command.slice(1)], { cwd: root, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 7_200_000, maxBuffer: 256 * 1024 * 1024 });
  if (ran.error || ran.status !== 0) throw Error(`BLOCKED: ${command.join(' ')} exited ${ran.status}${ran.error ? ` (${ran.error.message})` : ''}: ${(ran.stderr ?? '').slice(-3000)}`);
  const line = ran.stdout.trim().split('\n').filter((text) => text.trim().startsWith('{')).at(-1);
  let report;
  try {
    report = JSON.parse(line ?? '');
  } catch {
    throw Error(`BLOCKED: ${command.join(' ')} printed no report: ${ran.stdout.slice(-2000)}`);
  }
  if (report.task !== TASK || !Array.isArray(report.runs) || report.runs.length !== 5) throw Error(`BLOCKED: the report isn't ${TASK}'s five runs: ${line.slice(0, 2000)}`);
  if (report.fingerprint?.build?.profile !== 'release') throw Error(`BLOCKED: the runs name the build ${JSON.stringify(report.fingerprint?.build ?? null)}, not a release build`);
  report.runs.forEach((reading, k) => {
    if (reading.loadStart !== planted || reading.loadEnd !== planted) throw Error(`BLOCKED: run ${k + 1} read the load ${reading.loadStart} to ${reading.loadEnd}, not the planted ${planted}: the stand-in didn't reach the reading`);
  });
  return report;
}

let measured;
function measure() {
  if (!measured) {
    try {
      measured = { report: run() };
    } catch (error) {
      measured = { error };
    }
  }
  if (measured.error) throw measured.error;
  return measured.report;
}

function judged(t, name, what) {
  const limit = TARGETS[name];
  const before = unfit(fingerprint());
  if (before.length) return t.skip(`INCONCLUSIVE: ${what} counts only on a fit reference Mac: ${before.join('; ')}`);
  const report = measure();
  const runs = report.runs.map((reading) => reading[name]);
  const loads = report.runs.map((reading) => ({ start: reading.loadStart, end: reading.loadEnd }));
  const idle = report.runs.map((reading) => reading.idle);
  report.runs.forEach((reading, k) => console.log(`${ID} ${name} run ${k + 1}: ${reading[name]} ms against ${limit} ms; idle ${reading.idle} thousandths of a core; load ${reading.loadStart} at its start and ${reading.loadEnd} at its end on ${cores} cores; water pass ${reading.water_pass_ms} ms, mirror ${reading.mirror_gpu_ms} ms`));
  if (runs.some((value) => !Number.isFinite(value) || value < 0)) throw Error(`BLOCKED: the runs' ${name} readings are ${JSON.stringify(runs)}`);
  const machine = fingerprint();
  const after = unfit(machine);
  if (after.length) return t.skip(`INCONCLUSIVE: the machine stopped being a fit reference Mac during the runs: ${after.join('; ')}`);
  const loaded = idle.flatMap((value, k) => (Number.isFinite(value) && value >= 1000 ? [] : [`run ${k + 1} left ${value} thousandths of a core idle`]));
  if (loaded.length) return t.skip(`INCONCLUSIVE: a run left under one core idle, so it counts neither way: ${loaded.join('; ')}`);
  const verdict = judgeLimit({ limit, runs, fingerprint: machine, loads, idle });
  console.log(`${ID} ${name}: ${verdict.status} on ${JSON.stringify(runs)} against ${limit}${verdict.reason ? ` (${verdict.reason})` : ''}`);
  if (verdict.status === 'BLOCKED') throw Error(`BLOCKED: ${verdict.reason}`);
  assert.notEqual(verdict.status, 'FAIL', `FAIL: ${what}: ${verdict.reason}`);
  assert.equal(verdict.status, 'PASS', `FAIL: on a fit reference Mac with every run leaving a core or more idle, the judge read ${what} ${verdict.status} beside a load of ${planted} on ${cores} cores: ${verdict.reason}`);
}

// deadline: the first test builds deep-gpu and times the runs, two hours for the run and half an hour beside it
test(`#166.198cb586 a lake filling half a 1080p frame with four waves, ripples and rain adds under 0.5 ms of GPU beside its mirror's own pass, judged on five runs by each run's idle cores`, { timeout: 9_000_000 }, (t) => {
  judged(t, 'lake_gpu_ms', "the lake's added GPU");
});

// deadline: the same runs as the first test, measured once, so this bound only covers a first test that never ran them
test(`#166.198cb586 a 256 × 256 plate's waves add under 0.1 ms of GPU in the vertex stage, judged on five runs by each run's idle cores`, { timeout: 9_000_000 }, (t) => {
  judged(t, 'waves_vertex_ms', "the plate's waves' added GPU");
});
