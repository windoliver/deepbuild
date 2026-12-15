import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const HERE = fileURLToPath(new URL('./', import.meta.url));
const WAIT_MINUTES = '30';
const PANEL = ['--panel', join('crates', 'deep-app', 'panels', 'codex')];

export const blocked = (why) => assert.fail(`BLOCKED: ${why}`);
export const inconclusive = (why) => assert.fail(`INCONCLUSIVE: ${why}; this is not a pass`);
const tail = (text = '') => String(text ?? '').trim().split('\n').slice(-8).join('\n').slice(-2000);
const noGrant = (run) => /^INCONCLUSIVE /m.test(run.stdout ?? '') || /^INCONCLUSIVE /m.test(run.stderr ?? '');

function gitEnv() {
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (key.startsWith('GIT_')) delete env[key];
  return { ...env, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' };
}

function git(args, options = {}) {
  const run = spawnSync('git', args, { cwd: ROOT, env: gitEnv(), encoding: 'utf8', ...options });
  if (run.status !== 0) blocked(`git ${args.join(' ')} exited ${run.status}: ${tail(run.stderr)}`);
  return run.stdout;
}

export const mergeBase = () => git(['merge-base', 'HEAD', 'origin/main']).trim();

function exportOf(commit) {
  const tree = join(tmpdir(), `deep-4382-redraft-4941-base-${commit.slice(0, 12)}`);
  const exported = join(tree, '.exported');
  if (existsSync(exported)) return tree;
  mkdirSync(tree, { recursive: true });
  const tar = join(mkdtempSync(join(tmpdir(), 'deep-4382-redraft-4941-tar-')), 'base.tar');
  git(['archive', '--format=tar', `--output=${tar}`, commit]);
  const unpacked = spawnSync('tar', ['-x', '-f', tar, '-C', tree], { encoding: 'utf8' });
  if (unpacked.status !== 0) blocked(`unpacking the merge base ${commit} failed: ${tail(unpacked.stderr)}`);
  writeFileSync(exported, `${commit}\n`);
  return tree;
}

function releaseDeepApp(tree, targetDir) {
  const run = spawnSync(join(ROOT, 'scripts', 'lease'), ['cargo', 'build', '--release', '--locked', '-p', 'deep-app', '--message-format=json'], {
    cwd: tree, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 4 * 3_600_000, killSignal: 'SIGKILL',
    env: { ...process.env, CARGO_TARGET_DIR: targetDir, DEEP_LEASE_WAIT: WAIT_MINUTES },
  });
  if (noGrant(run)) inconclusive(`no build grant within ${WAIT_MINUTES} minutes, so the release deep-app in ${tree} was not built: ${tail(run.stdout)}`);
  if (run.error || run.status !== 0) blocked(`cargo build --release --locked -p deep-app in ${tree} exited ${run.status ?? run.error?.message}: ${tail(run.stderr)}`);
  const artifact = run.stdout.split('\n').filter((line) => line.startsWith('{')).map((line) => JSON.parse(line))
    .find((message) => message.reason === 'compiler-artifact' && message.target?.name === 'deep-app' && message.executable);
  if (!artifact) blocked(`cargo built no deep-app executable in ${tree}`);
  return artifact.executable;
}

let head;
export function headApp() {
  head ??= { argv: [releaseDeepApp(ROOT, process.env.CARGO_TARGET_DIR ?? join(ROOT, 'target')), ...PANEL], cwd: ROOT };
  return head;
}

let base;
export function mergeBaseApp() {
  if (base) return base;
  const commit = mergeBase();
  const tree = exportOf(commit);
  base = { commit, argv: [releaseDeepApp(tree, join(tree, 'target')), ...PANEL], cwd: tree };
  return base;
}

export function residentHolder() {
  const dir = mkdtempSync(join(tmpdir(), 'deep-4382-redraft-4941-holder-'));
  const source = join(dir, 'holds.c');
  writeFileSync(source, '#include <stdlib.h>\n#include <unistd.h>\nint main(int argc,char**argv){size_t n=strtoull(argv[1],0,10);unsigned char*p=malloc(n);if(!p)return 3;arc4random_buf(p,n);for(;;)pause();}\n');
  const compiled = spawnSync('cc', ['-O0', '-o', join(dir, 'holds'), source], { encoding: 'utf8' });
  if (compiled.status !== 0) blocked(`cc failed: ${compiled.stderr}`);
  return join(dir, 'holds');
}

export function idleReadings(subjects, runs = 5) {
  const spec = join(mkdtempSync(join(tmpdir(), 'deep-4382-redraft-4941-spec-')), 'subjects.json');
  writeFileSync(spec, JSON.stringify({ subjects, runs }));
  const run = spawnSync(process.execPath, [join(ROOT, 'scripts', 'throttle.mjs'), 'timed', '--wait', WAIT_MINUTES, '--', process.execPath, join(HERE, 'measure.mjs'), spec], {
    cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 3 * 3_600_000, killSignal: 'SIGKILL',
  });
  if (noGrant(run)) inconclusive(`no timed grant within ${WAIT_MINUTES} minutes, so the idle readings were not taken: ${tail(run.stdout)}`);
  const last = (run.stdout ?? '').trim().split('\n').reverse().find((line) => line.startsWith('{'));
  if (run.status !== 0 || !last) blocked(`measure.mjs exited ${run.status ?? run.error?.message}: ${tail(run.stderr)} ${tail(run.stdout)}`);
  return JSON.parse(last);
}

export const megabytes = (bytes) => (bytes / 2 ** 20).toFixed(1);
