import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeLimit } from '../../../scripts/benchmark.mjs';

export const ID = '#4382.c70930bc';
export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const HERE = fileURLToPath(new URL('.', import.meta.url));
export const BASE = process.env.DEEP_4382_BASE || '552df8a88489690646492a5d049673aaeee4c410';
export const GRANT_WAIT_MINUTES = '30';
export const TWIN_MIB = 512;

const THROTTLE = join(REPO, 'scripts', 'throttle.mjs');
const LEASE = join(REPO, 'scripts', 'lease');
const EXPORTED = '.deep-4382-c70930bc-exported';

export const blocked = (why) => assert.fail(`BLOCKED: ${why}`);
export const inconclusive = (why) => assert.fail(`INCONCLUSIVE: ${why}; this is not a pass`);
const tail = (text = '') => String(text ?? '').trim().split('\n').slice(-12).join('\n').slice(-2500);

const gitEnv = () => Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));

function git(args, cwd = REPO) {
  const run = spawnSync('git', args, { cwd, env: gitEnv(), encoding: 'utf8', maxBuffer: 1 << 26 });
  if (run.status !== 0) blocked(`git ${args.join(' ')} exited ${run.status}: ${tail(run.stderr)}`);
  return run.stdout.trim();
}

export function commits() {
  const base = git(['rev-parse', '--verify', `${BASE}^{commit}`]);
  const head = git(['rev-parse', 'HEAD']);
  return { base, head, same: base === head };
}

function exportedBase(base) {
  const folder = join(tmpdir(), `deep-4382-c70930bc-base-${base}`);
  if (existsSync(join(folder, EXPORTED))) return folder;
  const staging = mkdtempSync(join(tmpdir(), `deep-4382-c70930bc-staging-`));
  try {
    const archive = `${staging}.tar`;
    git(['archive', '--format=tar', '-o', archive, base]);
    const untar = spawnSync('tar', ['-xf', archive, '-C', staging], { encoding: 'utf8' });
    rmSync(archive, { force: true });
    if (untar.status !== 0) blocked(`tar -xf of the base's archive exited ${untar.status}: ${tail(untar.stderr)}`);
    writeFileSync(join(staging, EXPORTED), `${base}\n`);
    renameSync(staging, folder);
  } catch (error) {
    rmSync(staging, { recursive: true, force: true });
    throw error;
  }
  return folder;
}

function leasedReleaseBuild(cwd, targetDir, what) {
  const run = spawnSync(LEASE, ['cargo', 'build', '--release', '--locked', '-p', 'deep-app'], {
    cwd, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 4 * 3_600_000, killSignal: 'SIGKILL',
    env: { ...process.env, CARGO_TARGET_DIR: targetDir, DEEP_LEASE_WAIT: GRANT_WAIT_MINUTES },
  });
  if (/^INCONCLUSIVE /m.test(run.stdout ?? '')) inconclusive(`no build grant in ${GRANT_WAIT_MINUTES} minutes for ${what}'s deep-app: ${tail(run.stdout)}`);
  if (run.error || run.status !== 0) blocked(`cargo build --release --locked -p deep-app for ${what} exited ${run.status ?? run.error?.message}: ${tail(run.stderr)}`);
  const binary = join(targetDir, 'release', 'deep-app');
  if (!existsSync(binary)) blocked(`the build for ${what} left no ${binary}`);
  return binary;
}

const built = new Map();
export function releaseApps() {
  const { base, head, same } = commits();
  if (!built.has('apps')) {
    const baseTree = exportedBase(base);
    built.set('apps', {
      base: leasedReleaseBuild(baseTree, join(baseTree, 'target'), `the merge base ${base}`),
      head: leasedReleaseBuild(REPO, join(REPO, 'target'), `the head ${head}`),
    });
  }
  return { ...built.get('apps'), commits: { base, head, same } };
}

export function compiledTwin() {
  const folder = mkdtempSync(join(tmpdir(), 'deep-4382-c70930bc-twin-'));
  const source = join(folder, 'holds-memory.c');
  writeFileSync(source, [
    '#include <stdio.h>',
    '#include <stdlib.h>',
    '#include <unistd.h>',
    'int main(int argc, char **argv) {',
    '  size_t bytes = (size_t)strtoull(argv[1], 0, 10) << 20;',
    '  char *held = malloc(bytes);',
    '  if (!held) return 2;',
    '  arc4random_buf(held, bytes);',
    '  fprintf(stderr, "first-frame-ms 0.0\\n");',
    '  for (;;) pause();',
    '}',
    '',
  ].join('\n'));
  const binary = join(folder, 'holds-memory');
  const cc = spawnSync('cc', ['-O1', '-o', binary, source], { encoding: 'utf8' });
  if (cc.status !== 0) blocked(`cc failed on the planted program: ${tail(cc.stderr)}`);
  return binary;
}

export function readIdleRss(programs) {
  const run = spawnSync(process.execPath, [THROTTLE, 'timed', '--wait', GRANT_WAIT_MINUTES, '--', process.execPath, join(HERE, 'read-idle-rss.mjs'), JSON.stringify({ programs })], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 26, timeout: 3 * 3_600_000, killSignal: 'SIGKILL',
  });
  if (/^INCONCLUSIVE /m.test(run.stdout ?? '')) inconclusive(`no timed grant in ${GRANT_WAIT_MINUTES} minutes, so no reading was taken: ${tail(run.stdout)}`);
  const last = (run.stdout ?? '').trim().split('\n').reverse().find((line) => line.startsWith('{'));
  if (run.error || run.status !== 0 || !last) blocked(`read-idle-rss.mjs under a timed grant exited ${run.status ?? run.error?.message}: ${tail(run.stderr)}\n${tail(run.stdout)}`);
  return JSON.parse(last);
}

const mib = (bytes) => (bytes / 2 ** 20).toFixed(1);

export function judgedAgainstBase(reading, candidate) {
  const base = reading.programs.base;
  const ran = reading.programs[candidate];
  const limit = Math.max(...base.runs);
  const verdict = judgeLimit({ limit, runs: ran.runs, fingerprint: reading.fingerprint, loads: ran.loads, idle: ran.idle });
  const shown = `${candidate} idle RSS ${ran.runs.map(mib).join(', ')} MiB against the merge base's worst of five ${mib(limit)} MiB (base runs ${base.runs.map(mib).join(', ')} MiB); ${candidate} idle cores ${JSON.stringify(ran.idle)}; loads ${JSON.stringify(ran.loads)}; machine ${reading.fingerprint?.model} ${reading.fingerprint?.chip}, power ${reading.fingerprint?.power}, low power ${reading.fingerprint?.lowPowerMode}, thermal ${reading.fingerprint?.thermalState}; first frames ms base ${JSON.stringify(base.firstFrameMs)} ${candidate} ${JSON.stringify(ran.firstFrameMs)}`;
  return { verdict, limit, shown };
}
