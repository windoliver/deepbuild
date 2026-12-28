import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CORES, PINNED_LOAD } from './pinned-load.mjs';

const ID = '#213.16543e66';
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const PRELOAD = new URL('./pinned-load.mjs', import.meta.url).href;
const TASK = 'logic-between-steps';
const COMMAND = ['node', 'benchmarks/canvas.mjs', 'between-steps'];
const LIMITS = { cast_256_ms: 1.3, mirror_1pct_ms: 0.1 };
const RUNS = 5;
const BENCH_MS = 16 * 60_000;
const TEST_MS = 17 * 60_000;

const { budgetsText } = await import(pathToFileURL(join(REPO, 'scripts/budget-tasks.mjs')).href);
const { judgeLimit, references } = await import(pathToFileURL(join(REPO, 'scripts/benchmark.mjs')).href);

const show = (value) => JSON.stringify(value);
const pinnedLoad = () => ({ start: loadavg()[0], end: loadavg()[0] });
const fit = (machine) => references.some((ref) => ref.model === machine?.model && ref.chip === machine?.chip && ref.memoryBytes === machine?.memoryBytes)
  && machine.power === 'ac' && machine.lowPowerMode === false && machine.thermalState === 'nominal' && Boolean(machine.macosBuild);

function lastReport(stdout) {
  const line = stdout.trim().split('\n').filter((text) => text.trim().startsWith('{')).at(-1);
  try {
    return line ? JSON.parse(line) : null;
  } catch {
    return null;
  }
}

test(`${ID} 256 rays in a level of 300 static shapes are answered in under 1.3 ms of CPU, a mirror of a 1,000,000-element f64 array whose writer changed 1% in 64 runs costs under 0.1 ms a step, and an item without services or mirrors gains no work, on the reference Mac`, {
  // deadline: two release builds, the assembler's build, a warm-up run and five runs of the task, under the lane's 20-minute cap
  timeout: TEST_MS,
}, (t) => {
  const stand = { model: references[0].model, chip: references[0].chip, memoryBytes: references[0].memoryBytes, power: 'ac', lowPowerMode: false, thermalState: 'nominal', macosBuild: 'stand-in' };
  const probeLoads = Array.from({ length: RUNS }, pinnedLoad);
  assert.ok(probeLoads.every(({ start, end }) => start > CORES && end > CORES), `the one-minute load is pinned above the ${CORES} cores in this process: ${show(probeLoads)}`);
  const probe = judgeLimit({ limit: 1, runs: Array(RUNS).fill(0.5), fingerprint: stand, loads: probeLoads, idle: Array(RUNS).fill(2000) });
  assert.equal(probe.status, 'PASS', `the judge of this budget, on a fit reference Mac with five runs within the limit that each left two cores idle beside a one-minute load of ${PINNED_LOAD} on ${CORES} cores, reads ${probe.status}: ${probe.reason ?? ''}`);

  const record = JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))).tasks.find(({ id }) => id === TASK);
  assert.deepEqual(record && { command: record.command, targets: record.targets, names: Array.isArray(record.criteria) && record.criteria.includes(ID) },
    { command: COMMAND, targets: { ...LIMITS, idle_work: 0 }, names: true },
    `the local preflight's task ${TASK} in benchmarks/budgets.json runs ${show(COMMAND)}, holds the criterion's targets and names ${ID}: ${show(record ?? null)}`);

  const ran = spawnSync(process.execPath, ['--import', PRELOAD, ...COMMAND.slice(1)], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024,
    // deadline: the task's builds and six runs end well inside the test's own bound, so a hung run fails the test instead of the lane
    timeout: BENCH_MS,
  });
  assert.equal(ran.status, 0, `${COMMAND.join(' ')} exited ${ran.status} (${ran.error?.message ?? ran.signal ?? 'no error'}): ${(ran.stderr ?? '').slice(-3000)}`);
  const report = lastReport(ran.stdout);
  assert.equal(report?.task, TASK, `${COMMAND.join(' ')} prints its report as its last JSON line: ${(ran.stdout ?? '').slice(-2000)}`);
  assert.equal(report.fingerprint?.build?.profile, 'release', `the task times a release build: ${show(report.fingerprint?.build ?? null)}`);
  const runs = Array.isArray(report.runs) ? report.runs : [];
  assert.equal(runs.length, RUNS, `the task gives five runs after its warm-up: ${show(report.runs ?? null)}`);
  const loads = runs.map((run) => ({ start: run.loadStart, end: run.loadEnd }));
  const idle = runs.map((run) => run.idle);
  assert.ok(loads.every(({ start, end }) => start === PINNED_LOAD && end === PINNED_LOAD), `each run of the task read the pinned one-minute load ${PINNED_LOAD} at its start and end: ${show(loads)}`);

  assert.deepEqual(runs.map((run) => run.idle_work), Array(RUNS).fill(0), `an item without services or mirrors reads service or mirror work at no step, in every run: ${show(runs.map((run) => run.idle_work))}`);
  for (const key of Object.keys(LIMITS)) {
    const values = runs.map((run) => run[key]);
    assert.ok(values.every((value) => Number.isFinite(value) && value > 0), `${key} is read in every run, as a time above 0: ${show(values)}`);
  }

  const machine = report.fingerprint;
  const judged = Object.entries(LIMITS).map(([key, limit]) => {
    const values = runs.map((run) => run[key]);
    return { key, values, ...judgeLimit({ limit, runs: values, fingerprint: machine, loads, idle }) };
  });
  const shown = judged.map(({ key, limit, values, status, reason }) => `${key} ${values.join(', ')} ms against ${limit} ms: ${status}${reason ? ` (${reason})` : ''}`).join('; ');
  const said = `${shown}; cores left idle over each run, in thousandths ${show(idle)}; one-minute load pinned at ${PINNED_LOAD} on ${CORES} cores; on ${machine?.model ?? 'an unnamed machine'} macOS ${machine?.macosBuild ?? 'unread'}`;
  t.diagnostic(`${ID} ${said}`);
  assert.deepEqual(judged.filter(({ status }) => status === 'FAIL' || status === 'BLOCKED').map(({ key, status }) => `${key} ${status}`), [], `a budget is over its limit or can't be judged: ${said}`);
  if (fit(machine) && idle.every((cores) => Number.isFinite(cores) && cores >= 1000)) {
    assert.deepEqual(judged.map(({ key, status }) => [key, status]), Object.keys(LIMITS).map((key) => [key, 'PASS']), `on a fit reference Mac whose every run left a core or more idle, each budget reads PASS: ${said}`);
    return;
  }
  if (judged.some(({ status }) => status !== 'PASS')) return t.skip(`INCONCLUSIVE ${said}`);
});
