import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const HERE = fileURLToPath(new URL('.', import.meta.url));
export const ID = {
  ac1: '#3526.9a4d9f44',
  ac7: '#3526.881343db',
};

const LEFT_OUT = ['tests', 'docs', 'packages', 'reports', 'packs'].map((folder) => `:(exclude)${folder}`);
const gitEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
const git = (args, options = {}) => execFileSync('git', args, { cwd: REPO, env: gitEnv, maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'pipe'], ...options });
const tail = (text = '') => String(text ?? '').trim().split('\n').slice(-15).join('\n').slice(-3000);

export function mergeBase() {
  try {
    return git(['merge-base', 'HEAD', 'origin/main'], { encoding: 'utf8' }).trim();
  } catch (error) {
    return assert.fail(`BLOCKED: HEAD has no merge base with origin/main: ${tail(error.stderr)}`);
  }
}

function scratch(t, prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

export function treeAt(t, rev) {
  const dir = scratch(t, 'deep-3526-base-');
  const tar = git(['archive', '--format=tar', rev, '--', '.', ...LEFT_OUT]);
  execFileSync('tar', ['-x', '-C', dir], { input: tar, maxBuffer: 1 << 30 });
  return dir;
}

export function plantedTree(t, additions) {
  const dir = scratch(t, 'deep-3526-planted-');
  const files = git(['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', '.', ...LEFT_OUT], { encoding: 'utf8' }).split('\0').filter(Boolean);
  for (const path of new Set(files)) {
    if (!existsSync(join(REPO, path))) continue;
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    cpSync(join(REPO, path), join(dir, path));
  }
  for (const [path, text] of Object.entries(additions)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    appendFileSync(join(dir, path), text);
  }
  return dir;
}

export function lint(root) {
  const run = spawnSync(process.execPath, [join(REPO, 'scripts', 'cache-lint.mjs'), ...(root === undefined ? [] : ['--root', root])], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 600_000 });
  const lines = (run.stdout ?? '').split('\n').map((line) => line.trimEnd());
  const fails = lines.filter((line) => line.startsWith('FAIL')).map((line) => {
    const m = /^FAIL cache: (\S+?):(\d+): (.+)$/.exec(line);
    return m ? { path: m[1], line: Number(m[2]), message: m[3] } : { path: null, line: null, message: line };
  });
  const passes = lines.filter((line) => line.startsWith('PASS cache'));
  const output = `exit ${run.status}${run.signal ? ` (${run.signal})` : ''}\n${run.stdout ?? ''}${run.stderr ?? ''}`;
  return { status: run.status, fails, passes, output: root === undefined ? output : output.replaceAll(root, '<tmp>') };
}

const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const names = (message, name) => new RegExp(`(?:^|[^\\w:])${escaped(name)}(?![\\w])`).test(message);

export function granted(cls, argv, minutes = '120') {
  const run = spawnSync(process.execPath, [join(REPO, 'scripts', 'throttle.mjs'), cls, '--wait', minutes, '--', ...argv], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 24 * 3_600_000, killSignal: 'SIGKILL',
    env: { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' },
  });
  if (/^INCONCLUSIVE no grant/m.test(run.stdout ?? '')) assert.fail(`INCONCLUSIVE: no ${cls} grant within ${minutes} minutes, so \`${argv.join(' ')}\` was not run: ${tail(run.stdout)}`);
  if (run.error) assert.fail(`BLOCKED: \`${argv.join(' ')}\` under a ${cls} grant did not finish: ${run.error.message}`);
  return run;
}
