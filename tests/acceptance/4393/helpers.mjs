import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const HERE = fileURLToPath(new URL('.', import.meta.url));
export const ID = {
  1: '#4393.2e056c3a',
  2: '#4393.25f94f3b',
  3: '#4393.9031447c',
  4: '#4393.76181b5e',
};
export const CORES = availableParallelism();
export const THREAD_COUNTS = [...new Set([1, 4, CORES])];
export const PLANT = { DEEP_THREADS_PLANT: 'completion_order_sum' };
export const VERTICES = 100_000;
export const CASES = 10_000;
export const BUILD_ENV = { CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
const WAIT_MINUTES = '60';
const THROTTLE = join(REPO, 'scripts', 'throttle.mjs');
const OWN = ['DEEP_THREADS', 'DEEP_THREADS_PLANT', 'DEEP_4393_PROBE_PLANT'];

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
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

export const targetDir = () => process.env.CARGO_TARGET_DIR ?? join(REPO, 'target');
export const release = (name) => join(targetDir(), 'release', name);
export const BINARIES = [
  ['deep-canvas', ['-p', 'deep-canvas', '--bin', 'deep-canvas']],
  ['deep-graph', ['-p', 'deep-graph', '--bin', 'deep-graph']],
  ['deep-replica', ['-p', 'deep-replica', '--bin', 'deep-replica', '--features', 'chrome-fixture']],
  ['deep-show', ['-p', 'deep-show', '--bin', 'deep-show']],
];

export function builtReleases() {
  const failed = {};
  for (const [name, args] of BINARIES) {
    const run = granted('build', ['cargo', 'build', '--locked', '--release', ...args]);
    if (run.status !== 0) failed[name] = `cargo build --locked --release ${args.join(' ')} exited ${run.status}: ${tail(run.stderr)}`;
  }
  return failed;
}

export function mergeBase() {
  try {
    return git(['merge-base', 'HEAD', 'origin/main'], { encoding: 'utf8' }).trim();
  } catch (error) {
    return assert.fail(`BLOCKED: HEAD has no merge base with origin/main: ${tail(error.stderr)}`);
  }
}

const probeRoot = () => join(targetDir(), 'acceptance-4393');

function exportedBaseCanvas(base) {
  const dir = join(probeRoot(), `base-${base.slice(0, 12)}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const archive = git(['archive', '--format=tar', base, 'crates/deep-canvas']);
  const untar = spawnSync('tar', ['-x', '-C', dir], { input: archive, maxBuffer: 1 << 30 });
  if (untar.status !== 0) assert.fail(`BLOCKED: the merge base's crates/deep-canvas did not unpack: ${tail(String(untar.stderr))}`);
  return join(dir, 'crates', 'deep-canvas');
}

function probeManifest(canvas, batch) {
  return [
    '[package]', 'name = "probe-4393"', 'version = "0.0.0"', 'edition = "2021"', 'publish = false', '',
    '[[bin]]', 'name = "probe-4393"', 'path = "main.rs"', '',
    '[dependencies]', `deep-canvas = { path = ${JSON.stringify(canvas)} }`, '',
    '[features]', `default = [${batch ? '"batch"' : ''}]`, 'batch = []', '',
    '[profile.release]', 'lto = "fat"', 'codegen-units = 1', 'opt-level = "s"', '',
    '[workspace]', '',
  ].join('\n');
}

export function builtProbe(side) {
  const canvas = side === 'base' ? exportedBaseCanvas(mergeBase()) : join(REPO, 'crates', 'deep-canvas');
  const dir = join(probeRoot(), `probe-${side}`);
  mkdirSync(dir, { recursive: true });
  copyFileSync(join(HERE, 'probe', 'main.rs'), join(dir, 'main.rs'));
  copyFileSync(join(REPO, 'Cargo.lock'), join(dir, 'Cargo.lock'));
  writeFileSync(join(dir, 'Cargo.toml'), probeManifest(canvas, side === 'change'));
  const target = join(dir, 'target');
  const run = granted('build', ['cargo', 'build', '--release', '--offline', '--manifest-path', join(dir, 'Cargo.toml')], { env: { CARGO_TARGET_DIR: target } });
  if (run.status !== 0) assert.fail(`BLOCKED: the ${side} probe (deep_canvas::expr from ${relative(REPO, canvas)}${side === 'change' ? ', with eval_batch' : ''}) does not build: ${tail(run.stderr)}`);
  return join(target, 'release', 'probe-4393');
}

export function threadEnv(threads, extra = {}) {
  const env = { ...process.env };
  for (const key of OWN) delete env[key];
  return { ...env, DEEP_THREADS: String(threads), ...extra };
}

const timeOf = (stderr, name) => Number(new RegExp(`^${name}\\s+([\\d.]+)\\s*$`, 'm').exec(stderr)?.[1] ?? NaN);

export function ran(bin, args, { input = '', env = process.env, timeout = 3_600_000 } = {}) {
  const started = performance.now();
  const run = spawnSync('/usr/bin/time', ['-p', bin, ...args], { cwd: REPO, input, env, maxBuffer: 1 << 30, timeout, killSignal: 'SIGKILL' });
  const ms = performance.now() - started;
  if (run.error) throw Error(`${bin} ${args.join(' ')}: ${run.error.message}`);
  if (run.status !== 0) throw Error(`${bin} ${args.join(' ')} exited ${run.status ?? run.signal}: ${tail(String(run.stderr))}`);
  const stderr = String(run.stderr);
  return { stdout: run.stdout, ms, real: timeOf(stderr, 'real'), cpu: timeOf(stderr, 'user') + timeOf(stderr, 'sys') };
}

export function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const UNARY = ['sin', 'cos', 'tan', 'exp', 'log', 'sqrt', 'abs', 'floor', 'ceil', 'fract', 'round', 'sign', 'tanh', 'sinh', 'cosh', 'atan', 'asin', 'acos', 'asinh', 'cbrt', 'log2', 'log10', 'log1p', 'expm1', 'erf', 'erfc', 'sinc', 'deg', 'rad'];
const BINARY = ['min', 'max', 'atan2', 'hypot', 'pow', 'mod'];
const OPS = ['+', '-', '*', '/', '^'];

const literal = (next) => String(Math.round((next() * 8 - 4) * 1000) / 1000);

export function seededExpression(next, depth) {
  const leaf = () => (next() < 0.55 ? ['x', 'y', 'z'][Math.floor(next() * 3)] : literal(next));
  if (depth === 0 || next() < 0.2) return leaf();
  const r = next();
  if (r < 0.35) {
    const op = OPS[Math.floor(next() * OPS.length)];
    return `(${seededExpression(next, depth - 1)} ${op} ${op === '^' ? literal(next) : seededExpression(next, depth - 1)})`;
  }
  if (r < 0.7) return `${UNARY[Math.floor(next() * UNARY.length)]}(${seededExpression(next, depth - 1)})`;
  if (r < 0.85) {
    const fn = BINARY[Math.floor(next() * BINARY.length)];
    return `${fn}(${seededExpression(next, depth - 1)}, ${fn === 'pow' ? literal(next) : seededExpression(next, depth - 1)})`;
  }
  if (r < 0.93) return `-${seededExpression(next, depth - 1)}`;
  return `clamp(${seededExpression(next, depth - 1)}, -1, 1)`;
}

export function seededCases(count = CASES) {
  const next = seeded(4393);
  return Array.from({ length: count }, () => seededExpression(next, 1 + Math.floor(next() * 5)));
}

export const FIELDS = [
  'sin(x * 3.1) * cos(y * 2.7) + 0.5 * z',
  'sqrt(x * x + y * y + z * z) - 1',
  'clamp(x * 0.5 + 0.5, 0, 1) * (1 - fract(y * 3))',
  'exp(-(x * x + y * y)) * (1 + 0.1 * sin(10 * z))',
  'atan2(y, x) / 3.14159 + hypot(x, z) * tanh(y)',
  'max(abs(x), max(abs(y), abs(z))) - 0.8',
  'floor(x * 4) / 4 + mod(y * 7, 1.5) - min(z, 0.25)',
  'pow(abs(x) + 1, 1.5) - log(abs(y) + 1) + cbrt(z)',
];

export const scratch = (prefix) => mkdtempSync(join(tmpdir(), `deep-4393-${prefix}-`));

export function writtenLines(dir, name, lines) {
  const path = join(dir, name);
  writeFileSync(path, `${lines.join('\n')}\n`);
  return path;
}

export function filesUnder(dir) {
  return readdirSync(dir, { recursive: true }).map(String).filter((p) => statSync(join(dir, p)).isFile()).sort().map((p) => [p, readFileSync(join(dir, p))]);
}

export function lastJson(stdout) {
  const line = String(stdout ?? '').trim().split('\n').reverse().find((l) => l.startsWith('{'));
  return line ? JSON.parse(line) : null;
}

export function measured(args) {
  const run = granted('timed', [process.execPath, join(HERE, 'measure.mjs'), ...args]);
  const reading = lastJson(run.stdout);
  if (run.status !== 0 || !reading) assert.fail(`BLOCKED: measure.mjs ${args.join(' ')} exited ${run.status}: ${tail(run.stderr)}\n${tail(run.stdout)}`);
  return reading;
}
