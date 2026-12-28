import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));

export const withHomeAsTilde = (text) => String(text ?? '').split(homedir()).join('~');

export function git(args, { cwd = root, env = {} } = {}) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: { ...process.env, ...env } });
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '', error: result.error };
}

export function mustGit(args, options) {
  const result = git(args, options);
  assert.equal(result.status, 0, `BLOCKED: git ${args.join(' ')} failed: ${withHomeAsTilde(result.stderr || result.error?.message)}`);
  return result.stdout;
}

export function mergeBase() {
  return mustGit(['merge-base', 'HEAD', 'origin/main']).trim();
}

export function workingTreeAsTree() {
  const scratch = mkdtempSync(join(tmpdir(), 'deep-1908-index-'));
  try {
    const index = join(scratch, 'index');
    copyFileSync(resolve(root, mustGit(['rev-parse', '--git-path', 'index']).trim()), index);
    const env = { GIT_INDEX_FILE: index };
    mustGit(['add', '-A', '--', '.'], { env });
    return mustGit(['write-tree'], { env }).trim();
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

export function checkoutOfTheChange(t) {
  const base = mergeBase();
  const tree = workingTreeAsTree();
  const dir = join(realpathSync(mkdtempSync(join(tmpdir(), 'deep-1908-change-'))), 'repo');
  mustGit(['worktree', 'add', '--detach', '--quiet', dir, base]);
  t.after(() => {
    git(['worktree', 'remove', '--force', dir]);
    rmSync(join(dir, '..'), { recursive: true, force: true });
  });
  mustGit(['read-tree', '-u', '--reset', tree], { cwd: dir });
  return { dir, base, tree };
}

export function changedPaths(base) {
  const tree = workingTreeAsTree();
  return mustGit(['diff', '--name-only', '--no-renames', base, tree]).split('\n').filter(Boolean);
}

export function runUnderBuildGrant(command, { cwd = root, env = {}, unset = [] } = {}) {
  const childEnv = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', NO_COLOR: '1', ...env };
  for (const key of unset) delete childEnv[key];
  const result = spawnSync(process.execPath, [join(root, 'scripts/throttle.mjs'), 'build', '--wait', '30', '--', ...command], {
    cwd,
    encoding: 'utf8',
    timeout: 3_600_000, // deadline: a cold cargo build of the canvas crates under a loaded machine's grant ends well inside an hour
    maxBuffer: 512 * 1024 * 1024,
    env: childEnv,
  });
  return { status: result.status, signal: result.signal, stdout: result.stdout ?? '', stderr: result.stderr ?? '', error: result.error };
}

export function describeRun(result, tail = 40) {
  const last = (text) => withHomeAsTilde(text).split('\n').slice(-tail).join('\n');
  return `exit ${result.status}${result.signal ? ` (${result.signal})` : ''}\nstdout (last ${tail} lines):\n${last(result.stdout)}\nstderr (last ${tail} lines):\n${last(result.stderr)}${result.error ? `\nerror: ${withHomeAsTilde(result.error.message)}` : ''}`;
}

export function assertTheRunWasGranted(result) {
  assert.ok(!result.error, `BLOCKED: the throttled command did not start or did not end\n${describeRun(result)}`);
  assert.notEqual(result.status, 3, `INCONCLUSIVE: no build grant came within 30 minutes, or the command could not complete, so nothing was checked\n${describeRun(result)}`);
  assert.doesNotMatch(result.stdout, /^BLOCKED throttle:/m, `BLOCKED: the throttle could not run the command\n${describeRun(result)}`);
}

export function failedTests(output) {
  return [...output.matchAll(/^test (\S+) \.\.\. FAILED$/gm)].map((match) => match[1]);
}

export function workspacePackages(cwd = root) {
  const result = spawnSync('cargo', ['metadata', '--no-deps', '--format-version', '1', '--locked', '--offline'], { cwd, encoding: 'utf8', maxBuffer: 1 << 28 });
  assert.equal(result.status, 0, `BLOCKED: cargo metadata failed in ${withHomeAsTilde(cwd)}: ${withHomeAsTilde(result.stderr || result.error?.message)}`);
  const real = realpathSync(cwd);
  return JSON.parse(result.stdout).packages.map((pkg) => ({
    name: pkg.name,
    dir: realpathSync(join(pkg.manifest_path, '..')).slice(real.length + 1),
  }));
}
