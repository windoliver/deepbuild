import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { plan } from '../../../scripts/affected.mjs';
import { knownFailures, readRun, reporting, testsOf, timed, worst } from '../../../scripts/lanes.mjs';
import { selectBinaries } from '../../../scripts/proof-binaries.mjs';
import { childEnv } from '../../../scripts/proof-runs.mjs';
import { edits, mergeBase } from '../2660/ac7.mjs';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const FOLDER = 'tests/acceptance/806';
const LEFT_TO_A_PERSON_ON_THE_BASE = ['tests/acceptance/806/live.test.ts (by hand)', 'tests/acceptance/806/unbound.test.ts (by hand)'];
const BUILD_LIMIT_MS = 30 * 60_000;
const RUN_LIMIT_MS = 90 * 60_000;

const gitEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
const testFilesOf = (folder) => spawnSync('git', ['ls-files', '-z', '--', folder], { cwd: REPO, env: gitEnv, encoding: 'utf8' }).stdout
  .split('\0').filter((path) => /\.test\.[cm]?[jt]s$/.test(path)).sort();

function lanesTake(folder) {
  const { blocks, timed: timedFiles, slow, skipped } = plan(REPO, testFilesOf(folder));
  return { run: [...blocks.alone.vitest, ...blocks.parallel.vitest, ...timedFiles.vitest, ...slow.vitest].sort(), leftOut: [...skipped].sort() };
}

function buildWhatTheLanesBuildFor(files) {
  for (const name of selectBinaries(REPO, files, true, true).target) {
    const built = spawnSync('cargo', ['build', '--locked', '--bin', name], { cwd: REPO, env: childEnv(), encoding: 'utf8', maxBuffer: 1 << 28, timeout: BUILD_LIMIT_MS });
    if (built.status !== 0) assert.fail(`BLOCKED: cargo build --locked --bin ${name}, which the lanes build for ${FOLDER}'s run, did not finish (exit ${built.status}${built.error ? `, ${built.error.message}` : ''}): ${String(built.stderr).trim().split('\n').slice(-12).join('\n')}`);
  }
}

function stopGroup(pid) {
  try {
    process.kill(-pid, 'SIGKILL');
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
  }
}

function runAsTheLanesRun(files) {
  const dir = mkdtempSync(join(tmpdir(), 'deep-2658-ac5-806-'));
  try {
    const command = [process.execPath, 'node_modules/vitest/vitest.mjs', 'run', '--no-file-parallelism', ...files];
    const reported = reporting(command, join(dir, 'report'));
    const run = spawnSync(reported.command[0], reported.command.slice(1), { cwd: REPO, env: childEnv({ ...reported.env, NO_COLOR: '1' }), encoding: 'utf8', maxBuffer: 1 << 28, timeout: RUN_LIMIT_MS, detached: true });
    if (run.error && run.pid > 0) stopGroup(run.pid);
    if (run.error?.code === 'ETIMEDOUT') assert.fail(`INCONCLUSIVE: ${FOLDER}'s lane files were stopped after ${RUN_LIMIT_MS / 60_000} minutes, with every process in their group, at load ${loadavg()[0].toFixed(0)}`);
    if (run.error) assert.fail(`BLOCKED: vitest did not run ${FOLDER}: ${run.error.message}`);
    const results = testsOf(command, REPO, { report: join(dir, 'report'), output: `${run.stdout}${run.stderr}`, status: run.status });
    if (!results) assert.fail(`BLOCKED: ${FOLDER}'s run left no report the lanes can read (exit ${run.status}): ${run.stderr.trim().split('\n').slice(-12).join('\n')}`);
    return readRun(results, run.status, REPO, timed);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(join(REPO, FOLDER, 'node_modules', '.vite'), { recursive: true, force: true });
  }
}

test('AC5 #2658.cc340abe tests/acceptance/806/ passes unchanged: its files are the merge base\'s, the lanes take the files the merge base\'s lane rules take, and every test of that run, read as the lanes read it, passes', { timeout: 3 * BUILD_LIMIT_MS + RUN_LIMIT_MS + 10 * 60_000 }, () => {
  const base = mergeBase();
  const changed = edits(FOLDER, base);
  assert.deepEqual(changed, [], `FAIL: ${FOLDER} is not unchanged from the merge base ${base.slice(0, 12)}: ${changed.join('; ')}`);
  const { run: files, leftOut } = lanesTake(FOLDER);
  assert.deepEqual(leftOut, LEFT_TO_A_PERSON_ON_THE_BASE, `FAIL: the lanes leave other files of ${FOLDER} out of its lane run than the merge base's lane rules do`);
  buildWhatTheLanesBuildFor(files);
  const read = runAsTheLanesRun(files);
  const retired = new Set((knownFailures(REPO).skips ?? []).filter(({ redraft }) => redraft).map(({ id }) => id));
  const passed = read.tests.filter(({ state }) => state === 'PASS');
  const unpassed = read.tests.filter(({ id, state }) => state !== 'PASS' && !(state === 'LISTED' && retired.has(id)));
  console.log(`${FOLDER} at ${base.slice(0, 12)}, as the lanes run it (${files.join(', ')}): ${passed.length} passed, ${unpassed.length} did not, ${read.tests.length - passed.length - unpassed.length} retired to a redraft, at load ${loadavg()[0].toFixed(0)}`);
  for (const { id, state, note } of read.tests) console.log(`  ${state} ${id}${note ? `: ${String(note).split('\n')[0].slice(0, 400)}` : ''}`);
  const missing = files.filter((file) => !read.tests.some(({ id }) => id.startsWith(`${file} › `)));
  assert.deepEqual(missing, [], `BLOCKED: ${FOLDER}'s run reports no test of ${missing.join(', ')}`);
  const state = worst(unpassed.map(({ state: s }) => s)) ?? 'FAIL';
  const lines = unpassed.map(({ id, state: s, note }) => `${s} ${id}: ${String(note ?? '').split('\n')[0].slice(0, 400)}`);
  assert.deepEqual(lines, [], `${state}: ${FOLDER} does not pass unchanged:\n  ${lines.join('\n  ')}`);
  assert.ok(passed.length > 0, `INCONCLUSIVE: no test of ${FOLDER} ran`);
});
