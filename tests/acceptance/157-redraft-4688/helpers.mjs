import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { cpus } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeLimit, measureOnce, references } from '../../../scripts/benchmark.mjs';
import { budgetsText } from '../../../scripts/budget-tasks.mjs';

export const CRITERION = '#157.d2250c69';
export const REPO = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const RUNNER = fileURLToPath(new URL('./export-once.mjs', import.meta.url));
export const FILM_SECONDS = 10;
export const FRAMES = 600;
export const DECODE_LIMIT_S = FILM_SECONDS / 8;
export const PROBE_LIMIT_S = 1;
export const RUN_MS = 600_000;

export function pinLoad() {
  const os = createRequire(import.meta.url)('node:os');
  const pinned = 4 * cpus().length + 0.5;
  os.loadavg = () => [pinned, pinned, pinned];
  syncBuiltinESMExports();
  return pinned;
}

export function recordNamesCriterion() {
  const budgets = JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json')));
  const task = (budgets.tasks ?? []).find((entry) => Array.isArray(entry.criteria) && entry.criteria.includes(CRITERION));
  assert.ok(task, `FAIL: benchmarks/budgets.json holds no task naming ${CRITERION}, so the local preflight's perf lane has nothing of this criterion to compare with the merge base`);
  return task;
}

export const BUILD_MS = 1_800_000;

export function showBinary() {
  // deadline: a cold release build of deep-show and its dependencies takes tens of minutes on a reference Mac; 30 min stops a stuck cargo
  const built = spawnSync('cargo', ['build', '--locked', '--release', '-p', 'deep-show', '--bin', 'deep-show'], { cwd: REPO, stdio: ['ignore', 'ignore', 'inherit'], timeout: BUILD_MS });
  if (built.status !== 0) throw Error(`BLOCKED: cargo build --locked --release -p deep-show --bin deep-show exited ${built.status}${built.error ? ` (${built.error.message})` : ''}`);
  const bin = join(REPO, 'target', 'release', 'deep-show');
  if (!existsSync(bin)) throw Error(`BLOCKED: ${bin} isn't there after the release build`);
  return bin;
}

export function unfit(machine) {
  const problems = [];
  if (!references.some((r) => r.model === machine.model && r.chip === machine.chip && r.memoryBytes === machine.memoryBytes))
    problems.push(`model ${machine.model}, chip ${machine.chip}, ${machine.memoryBytes} bytes is none of ${references.map((r) => r.name).join(', ')}`);
  if (machine.power !== 'ac') problems.push(`power is ${machine.power}, not mains`);
  if (machine.lowPowerMode !== false) problems.push(`Low Power Mode is ${machine.lowPowerMode}`);
  if (machine.thermalState !== 'nominal') problems.push(`thermal state is ${machine.thermalState}, not nominal`);
  if (!machine.macosBuild) problems.push('the macOS build is missing');
  return problems;
}

export function exportOnce(bin, pinned, label) {
  // deadline: a release export of 600 1080p frames with its read-back takes well under a minute; 600 s stops a hung one far past that
  const run = measureOnce([process.execPath, RUNNER, bin], REPO, false, RUN_MS, false);
  if (run.loadStart !== pinned || run.loadEnd !== pinned)
    throw Error(`BLOCKED: the load stand-in didn't reach scripts/benchmark.mjs: it read ${run.loadStart} and ${run.loadEnd}, not ${pinned}`);
  const line = run.stdout.trim().split('\n').reverse().find((text) => text.startsWith('{'));
  let summary = null;
  try { summary = JSON.parse(line ?? ''); } catch { summary = null; }
  assert.ok(run.status === 0 && summary?.outcome === 'exported', `FAIL: ${label}: the 10 s 1920 × 1080 film at 60 fps wasn't delivered as H.264 with AAC (exit ${run.status}): ${run.output.slice(0, 3000)}`);
  assert.equal(summary.frames, FRAMES, `FAIL: ${label}: export.fidelity read ${summary.frames} frames back from the delivery, not ${FRAMES}`);
  assert.ok(Number.isFinite(summary.decode_seconds) && summary.decode_seconds >= 0, `FAIL: ${label}: the receipt gives no fidelity.decode_seconds: ${JSON.stringify(summary)}`);
  assert.ok(Number.isFinite(summary.probe_seconds) && summary.probe_seconds >= 0, `FAIL: ${label}: the receipt gives no color_probe.seconds: ${JSON.stringify(summary)}`);
  const reading = { decode: summary.decode_seconds, probe: summary.probe_seconds, idle: run.idle ?? null, loads: { start: run.loadStart, end: run.loadEnd }, elapsedMs: Math.round(run.elapsedMs) };
  console.log(`${CRITERION} ${label}: decode ${reading.decode} s (${(FILM_SECONDS / reading.decode).toFixed(1)}x real time), probe ${reading.probe} s, idle ${reading.idle} thousandths of a core, loads ${reading.loads.start} -> ${reading.loads.end}, whole run ${reading.elapsedMs} ms`);
  return reading;
}

export function judged(name, limit, readings, machine) {
  const verdict = judgeLimit({ limit, runs: readings.map((r) => r[name]), fingerprint: machine, loads: readings.map((r) => r.loads), idle: readings.map((r) => r.idle) });
  const shown = `${name} within ${limit} s: ${verdict.status} on ${JSON.stringify(verdict.runs)}${verdict.reason ? `: ${verdict.reason}` : ''}`;
  console.log(`${CRITERION} ${shown}`);
  return { verdict, shown };
}

export function settle({ verdict, shown }) {
  if (verdict.status === 'BLOCKED') throw Error(`BLOCKED: ${shown}`);
  assert.notEqual(verdict.status, 'FAIL', `FAIL: ${shown}`);
  assert.equal(verdict.status, 'PASS', `FAIL: on a fit reference Mac with every run leaving one core or more idle, judgeLimit read ${shown}; the load planted above the cores must decide nothing`);
}
