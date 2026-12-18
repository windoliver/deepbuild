import { spawnSync } from 'node:child_process';
import { chmodSync, constants, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const LANE_TIMEOUT_MS = 3 * 60 * 60 * 1000;
export const WORKFLOW = '.github/workflows/ci.yml';
export const LOCKED = 'notes/locked.md';

const runGit = (cwd, args, input) => spawnSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], { cwd, input, encoding: 'utf8', maxBuffer: 1 << 30 });

function git(cwd, args, input) {
  const result = runGit(cwd, args, input);
  if (result.status !== 0) throw new Error(`git ${args.join(' ')} exited ${result.status}: ${result.stderr}`);
  return result.stdout;
}

const optionalGit = (cwd, args) => {
  const result = runGit(cwd, args);
  return result.status === 0 ? result.stdout.trim() : null;
};

function copyInto(repo, path) {
  const from = join(CHECKOUT, path);
  if (!existsSync(from) && !isLink(from)) return;
  mkdirSync(dirname(join(repo, path)), { recursive: true });
  cpSync(from, join(repo, path), { recursive: true, verbatimSymlinks: true, mode: constants.COPYFILE_FICLONE });
}

const isLink = (path) => {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
};

export function laneEnvironment(sandbox) {
  const env = { ...process.env, CARGO_TARGET_DIR: join(sandbox, 'target') };
  for (const key of ['NODE_TEST_CONTEXT', 'DEEP_HUB_PLANT', 'DEEP_BIN_DIR', 'DEEP_PREFLIGHT', 'DEEP_OPEN_ISSUES']) delete env[key];
  return env;
}

export function mirrorCheckout() {
  const sandbox = realpathSync(mkdtempSync(join(tmpdir(), 'deep-246-lint-')));
  const repo = join(sandbox, 'repo');
  git(sandbox, ['clone', '-q', '--shared', '--no-checkout', CHECKOUT, repo]);
  git(repo, ['update-ref', '--no-deref', 'HEAD', git(CHECKOUT, ['rev-parse', 'HEAD']).trim()]);
  git(repo, ['fetch', '-q', '--prune', '--no-tags', CHECKOUT, '+refs/*:refs/*']);
  git(repo, ['read-tree', '--empty']);
  git(repo, ['update-index', '-z', '--index-info'], git(CHECKOUT, ['ls-files', '-s', '-z']));
  for (const path of git(CHECKOUT, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']).split('\0').filter(Boolean)) copyInto(repo, path);
  if (existsSync(join(CHECKOUT, 'node_modules'))) copyInto(repo, 'node_modules');
  const origin = optionalGit(CHECKOUT, ['remote', 'get-url', 'origin']);
  if (origin) git(repo, ['remote', 'set-url', 'origin', origin]);
  runGit(repo, ['update-index', '-q', '--refresh']);
  const built = spawnSync('sh', ['scripts/lease', 'npm', 'run', 'build'], { cwd: repo, env: laneEnvironment(sandbox), encoding: 'utf8', timeout: LANE_TIMEOUT_MS, maxBuffer: 1 << 30 });
  if (built.status !== 0) throw new Error(`npm run build in the mirror exited ${built.status ?? built.signal}:\n${built.stdout}\n${built.stderr}`);
  return { sandbox, repo };
}

export function removeMirror({ sandbox }) {
  rmSync(sandbox, { recursive: true, force: true });
}

export function runLintLane({ sandbox, repo }) {
  const program = `const { checks, runLanes } = await import(${JSON.stringify(pathToFileURL(join(repo, 'scripts', 'lanes.mjs')).href)});
process.exitCode = runLanes(checks.filter(({ name }) => name === 'lint'));`;
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', program], { cwd: repo, env: laneEnvironment(sandbox), encoding: 'utf8', timeout: LANE_TIMEOUT_MS, maxBuffer: 1 << 30 });
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}${result.signal ? `\nSTOPPED by ${result.signal}` : ''}`;
  return { status: result.status, output, lines: output.split('\n') };
}

export const laneVerdicts = (run) => run.lines.filter((line) => /^(?:PASS lint \(|(?:FAIL|INVALID|BLOCKED|INCONCLUSIVE) lint(?: \(platform\))?: )/.test(line));

export function plantWorkflow(repo) {
  mkdirSync(join(repo, dirname(WORKFLOW)), { recursive: true });
  writeFileSync(join(repo, WORKFLOW), 'name: ci\non: push\njobs:\n  lint:\n    runs-on: ubuntu-latest\n    steps:\n      - run: scripts/preflight\n');
  return () => {
    rmSync(join(repo, dirname(WORKFLOW)), { recursive: true, force: true });
    if (!readdirSync(join(repo, '.github')).length) rmSync(join(repo, '.github'), { recursive: true });
  };
}

export function plantUnreadableTrackedNote(repo) {
  mkdirSync(join(repo, dirname(LOCKED)), { recursive: true });
  writeFileSync(join(repo, LOCKED), '# Plan\n\nA note that no one may read.\n');
  git(repo, ['add', '--', LOCKED]);
  chmodSync(join(repo, LOCKED), 0o000);
  return () => {
    chmodSync(join(repo, LOCKED), 0o644);
    git(repo, ['rm', '-q', '--cached', '--', LOCKED]);
    rmSync(join(repo, dirname(LOCKED)), { recursive: true, force: true });
  };
}
