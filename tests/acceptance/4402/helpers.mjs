import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeLimit } from '../../../scripts/benchmark.mjs';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const HERE = fileURLToPath(new URL('.', import.meta.url));
export const ID = {
  1: '#4402.ba33b592',
  2: '#4402.f426aab9',
  3: '#4402.c5b701b9',
};
export const CORES = availableParallelism();
export const MESHES = 8;
export const HEAVY = { vertices: 251 * 201, triangles: 100_000 };
export const LIGHT = { vertices: 3 * 4, triangles: 12 };
export const BUILD_ENV = { CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', DEEP_LEASE_WAIT: '60' };
const WAIT_MINUTES = '60';
const THROTTLE = join(REPO, 'scripts', 'throttle.mjs');
const LEASE = join(REPO, 'scripts', 'lease');

export const tail = (text = '') => String(text ?? '').trim().split('\n').slice(-15).join('\n').slice(-3000);
const gitEnv = () => Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
export const git = (args, options = {}) => execFileSync('git', args, { cwd: REPO, env: gitEnv(), maxBuffer: 1 << 30, stdio: ['pipe', 'pipe', 'pipe'], ...options });

export function granted(cls, argv, { env = {}, timeout = 6 * 3_600_000, cwd = REPO } = {}) {
  const run = spawnSync(process.execPath, [THROTTLE, cls, '--wait', WAIT_MINUTES, '--', ...argv], {
    cwd, encoding: 'utf8', maxBuffer: 1 << 30, timeout, killSignal: 'SIGKILL',
    env: { ...process.env, ...BUILD_ENV, ...env },
  });
  if (/^INCONCLUSIVE no grant/m.test(run.stdout ?? '')) assert.fail(`INCONCLUSIVE: no ${cls} grant within ${WAIT_MINUTES} minutes, so \`${argv.join(' ')}\` was not run: ${tail(run.stdout)}`);
  if (run.error) assert.fail(`BLOCKED: \`${argv.join(' ')}\` under a ${cls} grant did not finish: ${run.error.message}`);
  return run;
}

export function mergeBase() {
  try {
    return git(['merge-base', 'HEAD', 'origin/main'], { encoding: 'utf8' }).trim();
  } catch (error) {
    return assert.fail(`BLOCKED: HEAD has no merge base with origin/main: ${tail(error.stderr)}`);
  }
}

const targetDir = () => process.env.CARGO_TARGET_DIR ?? join(REPO, 'target');
const probeRoot = () => join(targetDir(), 'acceptance-4402');

function exportedBaseTree(base) {
  const dir = join(probeRoot(), `base-${base.slice(0, 12)}`);
  const complete = join(dir, '.exported');
  if (existsSync(complete)) return dir;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const archive = git(['archive', '--format=tar', base, '--', '.', ':(exclude)docs']);
  const untar = spawnSync('tar', ['-x', '-C', dir], { input: archive, maxBuffer: 1 << 30 });
  if (untar.status !== 0) assert.fail(`BLOCKED: the merge base's tree did not unpack: ${tail(String(untar.stderr))}`);
  writeFileSync(complete, `${base}\n`);
  return dir;
}

function patchesOf(root) {
  const manifest = readFileSync(join(root, 'Cargo.toml'), 'utf8');
  const table = /^\[patch\.crates-io\][^\n]*\n([\s\S]*?)(?=^\[|(?![\s\S]))/m.exec(manifest)?.[1] ?? '';
  return table.replace(/path\s*=\s*"([^"]+)"/g, (_, path) => `path = ${JSON.stringify(join(root, path))}`);
}

function probeManifest(root) {
  return [
    '[package]', 'name = "probe-4402"', 'version = "0.0.0"', 'edition = "2021"', 'publish = false', '',
    '[[bin]]', 'name = "probe-4402"', 'path = "main.rs"', '',
    '[dependencies]',
    `deep-canvas-scene3d = { path = ${JSON.stringify(join(root, 'crates', 'deep-canvas-scene3d'))} }`,
    'serde_json = "1"', 'libc = "0.2"', '',
    '[profile.release]', 'opt-level = 3', 'debug = false', '',
    '[patch.crates-io]', patchesOf(root), '',
    '[workspace]', '',
  ].join('\n');
}

export function builtProbe(side) {
  const root = side === 'base' ? exportedBaseTree(mergeBase()) : REPO;
  const dir = join(probeRoot(), `probe-${side}`);
  mkdirSync(dir, { recursive: true });
  copyFileSync(join(HERE, 'probe', 'main.rs'), join(dir, 'main.rs'));
  copyFileSync(join(HERE, 'glb.rs'), join(dir, 'glb.rs'));
  copyFileSync(join(root, 'Cargo.lock'), join(dir, 'Cargo.lock'));
  writeFileSync(join(dir, 'Cargo.toml'), probeManifest(root));
  const target = join(dir, 'target');
  const run = granted('build', ['sh', LEASE, 'cargo', 'build', '--release', '--offline', '--manifest-path', join(dir, 'Cargo.toml')], { env: { CARGO_TARGET_DIR: target } });
  if (run.status !== 0) assert.fail(`BLOCKED: the ${side} probe (deep_canvas_scene3d::gltf from ${relative(REPO, root) || 'this checkout'}) does not build: ${tail(run.stderr)}`);
  return join(target, 'release', 'probe-4402');
}

export function lastJson(stdout) {
  const line = String(stdout ?? '').trim().split('\n').reverse().find((l) => l.startsWith('{'));
  return line ? JSON.parse(line) : null;
}

const timeOf = (stderr, name) => Number(new RegExp(`^${name}\\s+([\\d.]+)\\s*$`, 'm').exec(stderr)?.[1] ?? NaN);

export function probeRun(probe, args) {
  const started = performance.now();
  const run = spawnSync('/usr/bin/time', ['-p', probe, ...args], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 3_600_000, killSignal: 'SIGKILL' });
  const wall = (performance.now() - started) / 1000;
  if (run.error) throw Error(`BLOCKED: ${probe} ${args.join(' ')}: ${run.error.message}`);
  const reading = lastJson(run.stdout);
  if (run.status !== 0 || !reading) throw Error(`BLOCKED: ${probe} ${args.join(' ')} exited ${run.status ?? run.signal}: ${tail(run.stderr)}`);
  return { reading, wall, cpu: timeOf(run.stderr, 'user') + timeOf(run.stderr, 'sys') };
}

export const probeReading = (probe, args) => probeRun(probe, args).reading;

export const scratch = (prefix) => mkdtempSync(join(tmpdir(), `deep-4402-${prefix}-`));

export function measured(args) {
  const run = granted('timed', [process.execPath, join(HERE, 'measure.mjs'), ...args]);
  const reading = lastJson(run.stdout);
  if (run.status !== 0 || !reading) assert.fail(`BLOCKED: measure.mjs exited ${run.status}: ${tail(run.stderr)}\n${tail(run.stdout)}`);
  return reading;
}

export function judged(name, { runs, loads, idle }, fingerprint, limit) {
  const verdict = judgeLimit({ limit, runs, fingerprint, loads, idle });
  const shown = `${name}: ${runs.map((r) => r.toFixed(4)).join(', ')} against ${limit.toFixed(4)}; idle ${JSON.stringify(idle)} thousandths of a core; loads ${loads.map((l) => `${l.start.toFixed(1)}→${l.end.toFixed(1)}`).join(', ')}; machine ${fingerprint?.model} ${fingerprint?.chip}`;
  console.log(`${verdict.status} ${shown}${verdict.reason ? `: ${verdict.reason}` : ''}`);
  return { status: verdict.status, line: `${verdict.status}: ${shown}${verdict.reason ? `: ${verdict.reason}` : ''}` };
}
