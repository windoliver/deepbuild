import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { redrafted } from '../../../scripts/lanes.mjs';
import { budgetsText, budgetsTextAt } from '../../../scripts/budget-tasks.mjs';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const SUITE_HOURS = 3;
const BUILD_HOURS = 4;
const TEST_FILE = /\.(?:test|spec)\.[cm]?[jt]sx?$/;
const INCONCLUSIVE = /^(?:[\w$]*Error: )?INCONCLUSIVE\b/;
const BLOCKED = /^(?:[\w$]*Error: )?BLOCKED\b/;
const SUITE_ENV = { 'tests/acceptance/402': { CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' } };
const MANIFEST = 'benchmarks/budgets.json';
const BUILDS = {
  'canvas-patch-settled': ['--release', '-p', 'deep-show', '--bin', 'deep-show'],
  'canvas-patch-dirty': ['--release', '-p', 'deep-show', '--bin', 'deep-show'],
  'terminal-60hz': ['-p', 'deep-show', '--bin', 'deep-show'],
};

const gitEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
const git = (cwd, args, input) => execFileSync('git', args, { cwd, env: gitEnv, encoding: 'utf8', input, maxBuffer: 1 << 28, stdio: ['pipe', 'pipe', 'pipe'] });
const firstLine = (text = '') => String(text ?? '').split('\n').find((line) => line.trim()) ?? '';
const tail = (text = '') => String(text ?? '').trim().split('\n').slice(-12).join('\n').slice(-2000);
const listed = (folder) => [...new Set(git(REPO, ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', folder]).split('\0').filter(Boolean))];
const edited = (cwd) => git(cwd, ['status', '--porcelain', '--untracked-files=no']).trim();

export function mergeBase() {
  try {
    return git(REPO, ['merge-base', 'HEAD', 'origin/main']).trim();
  } catch (error) {
    return assert.fail(`BLOCKED: HEAD has no merge base with origin/main in ${REPO}: ${firstLine(error.stderr)}; fetch main`);
  }
}

export function edits(folder, base, kept = () => true) {
  const then = new Map(git(REPO, ['ls-tree', '-r', '-z', '--full-tree', base, '--', folder]).split('\0').filter(Boolean).map((row) => {
    const tab = row.indexOf('\t');
    return [row.slice(tab + 1), row.slice(0, tab).split(' ')[2]];
  }).filter(([path]) => kept(path)));
  const present = listed(folder).filter((path) => kept(path) && existsSync(join(REPO, path)));
  const hashes = present.length ? git(REPO, ['hash-object', '--stdin-paths'], `${present.join('\n')}\n`).trim().split('\n') : [];
  const now = new Map(present.map((path, index) => [path, hashes[index]]));
  return [...new Set([...then.keys(), ...now.keys()])].sort().flatMap((path) => {
    if (!then.has(path)) return [`${path} is not in the merge base`];
    if (!now.has(path)) return [`${path} is gone`];
    return then.get(path) === now.get(path) ? [] : [`${path} differs from the merge base's`];
  });
}

export function runSuite(folder) {
  const vitest = join(REPO, 'node_modules', 'vitest', 'vitest.mjs');
  if (!existsSync(vitest)) assert.fail(`BLOCKED: vitest is not installed in ${REPO}; run npm ci and npm run build --workspaces there`);
  const files = listed(folder).filter((path) => TEST_FILE.test(path) && !path.split('/').includes('node_modules')).sort();
  const standIns = files.filter((path) => redrafted[path]).map((path) => [path, `${redrafted[path]}${path.slice(path.lastIndexOf('/') + 1)}`]);
  const astray = standIns.filter(([, to]) => !files.includes(to));
  if (astray.length) assert.fail(`BLOCKED: ${astray.map(([from, to]) => `${from} runs as its redraft ${to} (redrafted in scripts/lanes.mjs), which is no test file of ${folder}`).join('; ')}`);
  const expected = files.filter((path) => !redrafted[path]);
  const dir = mkdtempSync(join(tmpdir(), 'deep-2660-ac7-'));
  const report = join(dir, 'report.json');
  try {
    const excluded = standIns.flatMap(([from]) => ['--exclude', relative(join(REPO, folder), join(REPO, from))]);
    const env = { ...process.env, NO_COLOR: '1', ...SUITE_ENV[folder] };
    delete env.DEEP_BIN_DIR;
    const run = spawnSync(process.execPath, [vitest, 'run', '--root', folder, '--no-file-parallelism', '--reporter=json', `--outputFile.json=${report}`, ...excluded],
      { cwd: REPO, env, encoding: 'utf8', timeout: SUITE_HOURS * 3_600_000, maxBuffer: 1 << 28, detached: true });
    if (run.error && run.pid > 0) {
      try {
        process.kill(-run.pid, 'SIGKILL');
      } catch (error) {
        if (error.code !== 'ESRCH') throw error;
      }
    }
    if (run.error?.code === 'ETIMEDOUT') assert.fail(`BLOCKED: ${folder}'s run was stopped after ${SUITE_HOURS} hours, with every process in its group`);
    if (run.error) assert.fail(`BLOCKED: vitest did not run ${folder}: ${run.error.message}`);
    if (!existsSync(report)) assert.fail(`BLOCKED: vitest wrote no report for ${folder} (exit ${run.status}): ${tail(run.stderr)}`);
    const { testResults = [] } = JSON.parse(readFileSync(report, 'utf8'));
    const failed = [];
    const blocked = [];
    const inconclusive = [];
    let passed = 0;
    const judge = (at, how, message) => (INCONCLUSIVE.test(message) ? inconclusive : BLOCKED.test(message) ? blocked : failed).push(`${at}: ${how}: ${message.slice(0, 600)}`);
    for (const file of testResults) {
      const at = relative(REPO, file.name);
      const tests = file.assertionResults ?? [];
      if (file.status === 'failed' && !tests.some((t) => t.status === 'failed')) judge(at, 'failed outside its tests', firstLine(file.message));
      for (const t of tests) {
        if (t.status === 'passed') passed += 1;
        else if (t.status === 'failed') judge(`${at} › ${t.fullName}`, 'failed', firstLine((t.failureMessages ?? []).join('\n')));
        else inconclusive.push(`${at} › ${t.fullName}: ${t.status}, so it ran nothing on this machine`);
      }
    }
    if (run.status !== 0 && !failed.length && !blocked.length && !inconclusive.length) failed.push(`${folder}'s run exits ${run.status} with no test failed: ${tail(run.stderr)}`);
    return { ran: testResults.map((file) => relative(REPO, file.name)).sort(), expected, failed, blocked, inconclusive, passed };
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(join(REPO, folder, 'node_modules', '.vite'), { recursive: true, force: true });
  }
}

function baseTree(base) {
  const given = process.env.DEEP_2660_BASE;
  if (!given) return assert.fail(`BLOCKED: set DEEP_2660_BASE to a clean checkout of the merge base ${base} of its own, with its own target folder (tests/acceptance/2660/README-ac7.md)`);
  const tree = resolve(given);
  let top = '';
  let head = '';
  try {
    top = git(tree, ['rev-parse', '--show-toplevel']).trim();
    head = git(tree, ['rev-parse', 'HEAD']).trim();
  } catch (error) {
    assert.fail(`BLOCKED: DEEP_2660_BASE (${tree}) is not a git checkout: ${firstLine(error.stderr)}`);
  }
  if (realpathSync(top) !== realpathSync(tree)) assert.fail(`BLOCKED: DEEP_2660_BASE (${tree}) is inside the checkout ${top}, not a checkout of its own`);
  if (realpathSync(tree) === realpathSync(REPO)) assert.fail('BLOCKED: DEEP_2660_BASE is this checkout; the merge base needs a checkout of its own');
  if (head !== base) assert.fail(`BLOCKED: DEEP_2660_BASE is at ${head}, not the merge base ${base}`);
  const touched = edited(tree);
  if (touched) assert.fail(`BLOCKED: DEEP_2660_BASE has edits to tracked files, so it is not the merge base: ${touched.split('\n').slice(0, 6).join('; ')}`);
  if (git(REPO, ['rev-parse', 'HEAD']).trim() === base && !edited(REPO)) assert.fail(`INCONCLUSIVE: this checkout is the merge base ${base} with no edits to tracked files, so both sides would run one program and nothing is compared`);
  return tree;
}

function build(cwd, args) {
  const run = spawnSync('cargo', ['build', '--locked', ...args], { cwd, encoding: 'utf8', timeout: BUILD_HOURS * 3_600_000, maxBuffer: 1 << 28 });
  if (run.status !== 0) assert.fail(`BLOCKED: cargo build --locked ${args.join(' ')} failed in ${cwd} (exit ${run.status}${run.error ? `, ${run.error.message}` : ''}): ${tail(run.stderr)}`);
}

export async function judgeBudget(id) {
  const base = mergeBase();
  const tree = baseTree(base);
  const moved = edits('benchmarks', base, (path) => path !== MANIFEST);
  assert.deepEqual(moved, [], `INCONCLUSIVE: the benchmarks are not the merge base's, so the two sides don't run one ${id}: ${moved.join('; ')}`);
  const now = JSON.parse(budgetsText(join(REPO, MANIFEST))).tasks.find((task) => task.id === id);
  const then = JSON.parse(budgetsTextAt(REPO, base)).tasks.find((task) => task.id === id);
  if (!then) assert.fail(`BLOCKED: ${MANIFEST} at the merge base ${base} has no task ${id}`);
  assert.ok(now, `FAIL: ${MANIFEST} on the change has no task ${id}`);
  assert.deepEqual(now.command, then.command, `INCONCLUSIVE: ${id}'s command is not the merge base's, so the two sides don't run one task`);
  delete process.env.CARGO_TARGET_DIR;
  for (const cwd of [REPO, tree]) build(cwd, BUILDS[id]);
  const { judgeTask } = await import(pathToFileURL(join(tree, 'scripts', 'benchmark.mjs')).href);
  let judged;
  try {
    judged = judgeTask(now, then, REPO, tree);
  } catch (error) {
    assert.fail(`BLOCKED: ${id} could not be measured on both sides: ${String(error.message).slice(0, 1500)}`);
  }
  const verdict = judged.instructions ?? { status: 'INCONCLUSIVE', reason: judged.work?.reason ?? 'the judge made no instruction comparison' };
  const median = (counts = []) => [...counts].sort((a, b) => a - b)[Math.floor(counts.length / 2)];
  const change = verdict.change == null ? '' : `, ${(verdict.change * 100).toFixed(2)}%`;
  return {
    status: verdict.status,
    reading: `${id} against ${base.slice(0, 12)}: instructions retired, median ${median(judged.now?.instructions)} on the change and ${median(judged.then?.instructions)} on the merge base over 20 paired rounds; ${verdict.status}${change}${verdict.reason ? `: ${verdict.reason}` : ''}`,
  };
}
