import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checks } from '../../../scripts/lanes.mjs';

export const checkoutRoot = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const lintLane = () => checks.find(({ name }) => name === 'lint');

export function plainEnv() {
  const env = { ...process.env };
  for (const name of ['NODE_TEST_CONTEXT', 'DEEP_HUB_PLANT', 'DEEP_BIN_DIR', 'GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES']) delete env[name];
  return env;
}

export function git(cwd, ...args) {
  const result = spawnSync('git', args, { cwd, env: plainEnv(), encoding: 'utf8', maxBuffer: 2 ** 28 });
  if (result.status !== 0) throw Error(`git ${args.join(' ')} exited ${result.status ?? result.error?.message}: ${result.stderr}`);
  return result.stdout;
}

function findOnPath(command) {
  for (const folder of (process.env.PATH ?? '').split(delimiter)) {
    const candidate = join(folder, command);
    if (folder && existsSync(candidate)) return candidate;
  }
  return null;
}

export function copyCheckoutAsItStands(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-246-lint-')));
  const copy = join(dir, 'checkout');
  t.after(() => {
    const locked = join(copy, 'notes', 'locked.md');
    if (existsSync(locked)) chmodSync(locked, 0o644);
    rmSync(dir, { recursive: true, force: true });
  });
  git(dir, 'clone', '--quiet', '--shared', '--no-checkout', checkoutRoot, copy);
  git(copy, 'checkout', '--quiet', '--detach', git(checkoutRoot, 'rev-parse', 'HEAD').trim());
  const upstream = spawnSync('git', ['rev-parse', '--verify', '--quiet', 'refs/remotes/origin/main'], { cwd: checkoutRoot, env: plainEnv(), encoding: 'utf8' });
  if (upstream.status === 0) git(copy, 'update-ref', 'refs/remotes/origin/main', upstream.stdout.trim());
  else git(copy, 'update-ref', '-d', 'refs/remotes/origin/main');
  for (const path of git(checkoutRoot, 'ls-files', '-z', '--modified', '--deleted', '--others', '--exclude-standard').split('\0').filter(Boolean)) {
    const from = join(checkoutRoot, path), to = join(copy, path);
    if (!existsSync(from)) rmSync(to, { force: true });
    else if (lstatSync(from).isFile()) {
      mkdirSync(dirname(to), { recursive: true });
      copyFileSync(from, to);
    }
  }
  if (existsSync(join(checkoutRoot, 'node_modules'))) symlinkSync(join(checkoutRoot, 'node_modules'), join(copy, 'node_modules'));
  return { dir, copy };
}

export function standInForLintCommandsOtherThanRepoRules(dir, copy) {
  const bin = join(dir, 'bin');
  mkdirSync(bin, { recursive: true });
  const subcommands = new Map();
  for (const [command, first] of lintLane().commands) {
    if (command === process.execPath) {
      if (first !== 'scripts/repo-rules.mjs') writeFileSync(join(copy, first), 'process.exitCode = 0;\n');
    } else subcommands.set(command, [...subcommands.get(command) ?? [], first]);
  }
  for (const [command, names] of subcommands) {
    const real = findOnPath(command);
    const passOn = real ? `exec ${JSON.stringify(real)} "$@"` : `echo "${command} is not on PATH" >&2; exit 127`;
    writeFileSync(join(bin, command), `#!/bin/sh\ncase "$1" in ${[...new Set(names)].join('|')}) exit 0;; esac\n${passOn}\n`, { mode: 0o755 });
  }
  return bin;
}

export function copyLaneEnv(dir, bin) {
  const env = plainEnv();
  const home = join(dir, 'home');
  mkdirSync(home, { recursive: true });
  const timedGrant = env.DEEP_THROTTLE?.startsWith('timed:');
  return {
    ...env,
    HOME: home,
    XDG_CACHE_HOME: join(home, '.cache'),
    CARGO_HOME: env.CARGO_HOME ?? join(homedir(), '.cargo'),
    RUSTUP_HOME: env.RUSTUP_HOME ?? join(homedir(), '.rustup'),
    CARGO_TARGET_DIR: resolve(checkoutRoot, env.CARGO_TARGET_DIR ?? 'target'),
    PATH: `${bin}${delimiter}${env.PATH ?? ''}`,
    ...(timedGrant ? {} : { DEEP_THROTTLE_TABLE: join(dir, 'throttle') }),
  };
}

export function runLintLane(cwd, env, timeout) {
  const code = `import { checks, runLanes } from ${JSON.stringify(pathToFileURL(join(checkoutRoot, 'scripts/lanes.mjs')).href)};
process.exitCode = await runLanes(checks.filter(({ name }) => name === 'lint'), { cwd: process.cwd() });`;
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', code], { cwd, env, encoding: 'utf8', maxBuffer: 2 ** 28, timeout, killSignal: 'SIGKILL' });
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '', error: result.error };
}

export const lintSummaries = (stdout) => stdout.split('\n').filter((line) => /^(?:PASS|FAIL|INVALID|BLOCKED|INCONCLUSIVE) lint\b/.test(line));

export function plantWorkflowFile(copy) {
  mkdirSync(join(copy, '.github', 'workflows'), { recursive: true });
  writeFileSync(join(copy, '.github', 'workflows', 'ci.yml'), 'name: ci\non: push\njobs: {}\n');
}

export function plantTrackedUnreadableNote(copy) {
  mkdirSync(join(copy, 'notes'), { recursive: true });
  writeFileSync(join(copy, 'notes', 'locked.md'), '# Locked\n\nA note nobody may read.\n');
  git(copy, 'add', '--', 'notes/locked.md');
  chmodSync(join(copy, 'notes', 'locked.md'), 0o000);
}
