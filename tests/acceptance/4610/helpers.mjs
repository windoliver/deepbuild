import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const CRITERIA = {
  six: '#4610.bea2d592',
  panels: '#4610.d942416d',
  seven: '#4610.3033ce13',
  lane: '#4610.f622634e',
  main: '#4610.343a5748',
};

export const SIX = [
  { script: 'agent-lines-lint', label: 'agent lines', first: 'packages/hub/src' },
  { script: 'cache-lint', label: 'cache', first: 'crates' },
  { script: 'bounded-wait-lint', label: 'bounded wait', first: 'crates' },
  { script: 'color-literal-guard', label: 'color literal', first: 'crates/deep-app/src' },
  { script: 'main-guard-lint', label: 'main guard', first: 'scripts' },
  { script: 'selection-lint', label: 'selection', first: 'crates/deep-app/src' },
];

export const SEVEN = [
  { script: 'blocking-call-guard', label: 'blocking call' },
  { script: 'command-lint', label: 'commands' },
  { script: 'exit-lint', label: 'exits' },
  { script: 'loads-lint', label: 'loads' },
  { script: 'plant-lint', label: 'plant' },
  { script: 'record-reader-guard', label: 'record reader' },
  { script: 'render-lint', label: 'render' },
];

const ENV = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));

export function git(cwd, args) {
  const run = spawnSync('git', args, { cwd, env: ENV, encoding: 'utf8' });
  assert.equal(run.status, 0, `git ${args.join(' ')}\n${run.stderr}`);
}

export function withHome(body) {
  const home = mkdtempSync(join(realpathSync(tmpdir()), 'home-4610-'));
  try {
    return body(home);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

export function emptyGitFolder(home) {
  const root = join(home, 'empty');
  mkdirSync(root);
  git(root, ['init', '--quiet']);
  return root;
}

export function writeFiles(root, files) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, dirname(path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
}

export function start(script, args = [], home) {
  const env = home ? { ...ENV, HOME: home } : ENV;
  const run = spawnSync(process.execPath, [join('scripts', script), ...args], { cwd: CHECKOUT, env, encoding: 'utf8', maxBuffer: 1 << 26 });
  return { status: run.status, lines: run.stdout.split('\n').filter(Boolean), stdout: run.stdout, shown: `${script}: exit ${run.status}\n${run.stdout}${run.stderr}` };
}

export const STACK_LINE = /^\s+at\s|node:internal|^node:\w+:\d+|^\w*Error\b|^Node\.js v/m;
export const HOME_PATH = /(?:^|[\s'"`(=:])\/(?:home|Users)\/[^/\s]+/m;

export function saysBlockedOnce(run, label, home) {
  assert.equal(run.status, 2, run.shown);
  const blocked = run.lines.filter((line) => line.startsWith('BLOCKED'));
  assert.equal(blocked.length, 1, run.shown);
  assert.ok(blocked[0].startsWith(`BLOCKED ${label}: ~/empty holds no `), run.shown);
  assert.ok(run.lines[run.lines.indexOf(blocked[0]) + 1]?.startsWith('  Fix:'), run.shown);
  assert.ok(!run.shown.includes(home), run.shown);
  return blocked[0];
}
