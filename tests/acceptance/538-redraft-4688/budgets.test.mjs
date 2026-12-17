import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpus } from 'node:os';
import { dirname, join } from 'node:path';
import { before, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ID = '#538.ed6f8052';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..', '..');
const CORES = cpus().length;
const LOAD = 4 * CORES + 4;
process.env.PLANT_538_LOAD = String(LOAD);
await import(pathToFileURL(join(HERE, 'plant-load.mjs')).href);
const { judgeLimit, references } = await import(pathToFileURL(join(ROOT, 'scripts', 'benchmark.mjs')).href);

const TASK = 'canvas-game-state';
const RUN_MS = 17 * 60_000;
const READINGS = ['compare_ms', 'remap_row_us', 'remap_layer_ms', 'upload_slots_ms', 'overlay_upload_ms', 'fit_check_ms', 'idle_steps'];
const BUDGETS = {
  compare: { key: 'compare_ms', limit: 0.2, what: 'comparing 1 MiB of arrays after a step (ms)' },
  row: { key: 'remap_row_us', limit: 20, what: 'remapping one changed row of a 9,216-row layer (µs)' },
  layer: { key: 'remap_layer_ms', limit: 1, what: 'remapping the whole 9,216-row layer (ms)' },
  slots: { key: 'upload_slots_ms', limit: 0.5, what: 'uploading 1,000 changed slots of a 100,000-slot instancer (ms)' },
  overlay: { key: 'overlay_upload_ms', limit: 0.1, what: 'a 256 × 256 overlay upload (ms)' },
  fit: { key: 'fit_check_ms', limit: 2000, what: 'the fit check over a 5,000-key table in three locales, at check (ms)' },
};

const shown = (value) => JSON.stringify(value) ?? 'undefined';

function measure() {
  const args = ['--import', pathToFileURL(join(HERE, 'plant-load.mjs')).href, join('benchmarks', 'canvas.mjs'), 'game-state'];
  const env = { ...process.env, PLANT_538_LOAD: String(LOAD) };
  delete env.NODE_TEST_CONTEXT;
  // deadline: the warm-up run, the five timed runs and the release builds of deep-show and deep-gpu, inside the lane's 20-minute cap
  const run = spawnSync(process.execPath, args, { cwd: ROOT, env, encoding: 'utf8', maxBuffer: 1 << 28, timeout: RUN_MS, killSignal: 'SIGKILL', detached: true });
  if (run.error) {
    try {
      if (run.pid > 0) process.kill(-run.pid, 'SIGKILL');
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
    }
    throw Error(`BLOCKED: node ${args.slice(2).join(' ')} didn't finish: ${run.error.message}`);
  }
  if (run.status !== 0) throw Error(`BLOCKED: node ${args.slice(2).join(' ')} exited ${run.status}: ${(run.stderr ?? '').slice(-3000)}`);
  const last = (run.stdout ?? '').split('\n').filter((line) => line.trim() !== '').at(-1);
  let report;
  try {
    report = JSON.parse(last ?? '');
  } catch {
    throw Error(`BLOCKED: node ${args.slice(2).join(' ')} printed no report as its last line: ${(run.stdout ?? '').slice(-2000)}`);
  }
  const problems = [];
  if (report?.task !== TASK) problems.push(`the report names the task ${shown(report?.task)}, not ${TASK}`);
  if (report?.fingerprint?.build?.profile !== 'release') problems.push(`the timed binaries are a ${shown(report?.fingerprint?.build?.profile)} build, not release`);
  if (!Array.isArray(report?.runs) || report.runs.length !== 5) problems.push(`the report holds ${shown(report?.runs?.length)} runs, not five after a warm-up`);
  else report.runs.forEach((r, k) => {
    for (const key of READINGS) if (!Number.isFinite(r?.[key])) problems.push(`run ${k + 1} reads ${key} ${shown(r?.[key])}, not a number`);
    if (r?.loadStart !== LOAD || r?.loadEnd !== LOAD) problems.push(`run ${k + 1} carries the load ${shown(r?.loadStart)} to ${shown(r?.loadEnd)}, not the planted ${LOAD}`);
  });
  if (problems.length) throw Error(`BLOCKED: ${problems.join('; ')}`);
  return report;
}

let measured = null;
before(() => {
  if (process.platform !== 'darwin') return;
  try {
    measured = { report: measure() };
  } catch (error) {
    measured = { error };
  }
});

function reportFor(t) {
  if (process.platform !== 'darwin') {
    t.skip(`INCONCLUSIVE: ${process.platform} is none of the reference Macs, where #538's budgets are timed`);
    return null;
  }
  if (measured?.error) throw measured.error;
  return measured.report;
}

function unfitness(machine) {
  const why = [];
  if (!references.some((r) => r.model === machine?.model && r.chip === machine?.chip && r.memoryBytes === machine?.memoryBytes))
    why.push(`${shown(machine?.model)}, ${shown(machine?.chip)}, ${shown(machine?.memoryBytes)} bytes is none of the reference Macs`);
  if (machine?.power !== 'ac') why.push(`power is ${shown(machine?.power)}, not mains`);
  if (machine?.lowPowerMode !== false) why.push(`Low Power Mode is ${shown(machine?.lowPowerMode)}`);
  if (machine?.thermalState !== 'nominal') why.push(`the thermal state is ${shown(machine?.thermalState)}`);
  if (!machine?.macosBuild) why.push('the macOS build is missing');
  return why;
}

function judgeBudget(t, report, { key, limit, what }) {
  const runs = report.runs.map((r) => r[key]);
  const loads = report.runs.map((r) => ({ start: r.loadStart, end: r.loadEnd }));
  const idle = report.runs.map((r) => r.idle);
  assert.ok(runs.every((ms) => ms > 0), `${ID} ${what}: every run times something, read ${shown(runs)}`);
  const verdict = judgeLimit({ limit, runs, fingerprint: report.fingerprint, loads, idle });
  const line = `${ID} ${what}: ${verdict?.status} on runs ${runs.join(', ')} against ${limit}; idle cores over each run, thousandths: ${shown(idle)}; one-minute load planted at ${LOAD} on ${CORES} cores${verdict?.reason ? ` (${verdict.reason})` : ''}`;
  t.diagnostic(line);
  if (verdict?.status === 'BLOCKED') throw Error(`BLOCKED: ${line}`);
  assert.notEqual(verdict?.status, 'FAIL', `FAIL: ${line}`);
  if (verdict?.status === 'INCONCLUSIVE') {
    const unfit = unfitness(report.fingerprint);
    const loaded = idle.flatMap((cores, k) => (Number.isFinite(cores) && cores >= 1000 ? [] : [`run ${k + 1} left ${shown(cores)} thousandths of a core idle`]));
    assert.ok(unfit.length + loaded.length > 0, `the judge read the load: a fit reference Mac with a core or more idle over every run, yet ${line}`);
    t.skip(`INCONCLUSIVE: ${[...unfit, ...loaded].join('; ')}: ${line}`);
    return;
  }
  assert.equal(verdict?.status, 'PASS', line);
}

it(`${ID} comparing 1 MiB of arrays after a step takes under 0.2 ms, and a document with no logic columns gains no work per frame`, (t) => {
  const report = reportFor(t);
  if (!report) return;
  const extra = report.runs.map((r) => r.idle_steps);
  assert.deepEqual(extra, [0, 0, 0, 0, 0], `${ID} a still document with text, a mark set and a group, and no logic columns, ran operators past a bare document's in its frames after the first, per run: ${shown(extra)}`);
  judgeBudget(t, report, BUDGETS.compare);
});

it(`${ID} remapping one changed row of a 9,216-row layer takes under 20 µs`, (t) => {
  const report = reportFor(t);
  if (report) judgeBudget(t, report, BUDGETS.row);
});

it(`${ID} remapping the whole 9,216-row layer takes under 1 ms`, (t) => {
  const report = reportFor(t);
  if (report) judgeBudget(t, report, BUDGETS.layer);
});

it(`${ID} uploading 1,000 changed slots of a 100,000-slot instancer takes under 0.5 ms`, (t) => {
  const report = reportFor(t);
  if (report) judgeBudget(t, report, BUDGETS.slots);
});

it(`${ID} a 256 × 256 overlay upload takes under 0.1 ms`, (t) => {
  const report = reportFor(t);
  if (report) judgeBudget(t, report, BUDGETS.overlay);
});

it(`${ID} the fit check over a 5,000-key table in three locales takes under 2 s at check`, (t) => {
  const report = reportFor(t);
  if (report) judgeBudget(t, report, BUDGETS.fit);
});
