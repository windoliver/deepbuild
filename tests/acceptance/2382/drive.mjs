import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLANTED_MANIFEST, PLANTED_SOURCE, SUITES, testNames, wiredSuites, worst } from './judges.mjs';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const STOP_MS = 10_000;

export function settle(tag, problems, show = 40) {
  if (!problems.length) return;
  const more = problems.length > show ? `\n  and ${problems.length - show} more` : '';
  const text = `${tag}: ${problems.length} finding${problems.length === 1 ? '' : 's'}:\n  ${problems.slice(0, show).join('\n  ')}${more}`;
  if (worst(problems) !== 'FAIL') throw Error(`${worst(problems)}: ${text}`);
  assert.fail(text);
}

const started = new Set();
const stopGroup = (pid, signal) => { try { process.kill(-pid, signal); } catch {} };
process.on('exit', () => { for (const pid of started) stopGroup(pid, 'SIGKILL'); });
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => process.exit(1));

export async function cargo(args, { minutes, cwd = REPO, env = {} }) {
  const dir = mkdtempSync(join(tmpdir(), 'deep-2382-run-'));
  const log = join(dir, 'log'), out = join(dir, 'out');
  const [both, alone] = [openSync(log, 'w'), openSync(out, 'w')];
  let cut = false, failure = null, bound, last;
  try {
    const [status, signal] = await new Promise((resolve) => {
      const child = spawn('cargo', args, { cwd, detached: true, stdio: ['ignore', args[0] === 'metadata' ? alone : both, both], env: { CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', ...process.env, ...env } });
      child.on('error', (error) => { failure = `spawn cargo ${error.code}`; resolve([null, null]); });
      child.on('close', (code, ended) => { started.delete(child.pid); resolve([code, ended]); });
      if (!child.pid) return;
      started.add(child.pid);
      // deadline: a cargo run that never ends is stopped with its process group, by the PID this test started, and read as INCONCLUSIVE
      bound = setTimeout(() => {
        cut = true;
        stopGroup(child.pid, 'SIGTERM');
        // deadline: a group that outlives its SIGTERM by ten seconds is killed, so no run is left behind
        last = setTimeout(() => stopGroup(child.pid, 'SIGKILL'), STOP_MS);
      }, minutes * 60_000);
    });
    return { status, signal, cut, failure, minutes, output: readFileSync(log, 'utf8'), stdout: readFileSync(out, 'utf8') };
  } finally {
    clearTimeout(bound);
    clearTimeout(last);
    closeSync(both);
    closeSync(alone);
    rmSync(dir, { recursive: true, force: true });
  }
}

export async function metadata() {
  const run = await cargo(['metadata', '--format-version', '1', '--locked'], { minutes: 5 });
  if (run.failure) throw Error(`BLOCKED: cargo could not run (${run.failure}): put cargo on PATH`);
  if (run.cut) throw Error(`INCONCLUSIVE: cargo metadata was stopped at its bound of ${run.minutes} minutes, so the scope crates are not known`);
  if (run.status !== 0) throw Error(`BLOCKED: cargo metadata exited ${run.status ?? run.signal}, so the scope crates are not known: ${run.output.trim().split('\n').at(-1)}`);
  return JSON.parse(run.stdout);
}

export async function plantedRun(args) {
  const dir = mkdtempSync(join(tmpdir(), 'deep-2382-planted-'));
  try {
    mkdirSync(join(dir, 'src'));
    writeFileSync(join(dir, 'Cargo.toml'), PLANTED_MANIFEST);
    writeFileSync(join(dir, 'src', 'lib.rs'), PLANTED_SOURCE);
    let channel;
    try { channel = readFileSync(join(REPO, 'rust-toolchain.toml'), 'utf8').match(/^channel\s*=\s*"([^"]+)"/m)?.[1]; } catch {}
    return await cargo(args, { minutes: 10, cwd: dir, env: { CLIPPY_CONF_DIR: join(REPO, 'lint', 'canvas'), CARGO_TARGET_DIR: join(dir, 'target'), ...(channel && !process.env.RUSTUP_TOOLCHAIN ? { RUSTUP_TOOLCHAIN: channel } : {}) } });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function git(args, input) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
  const run = spawnSync('git', args, { cwd: REPO, input, maxBuffer: 1 << 30, env });
  if (run.status !== 0) throw Error(`BLOCKED: git ${args.slice(0, 2).join(' ')} failed, so the merge base can't be read: ${(run.error?.message ?? run.stderr?.toString() ?? '').trim().split('\n')[0]}`);
  return run.stdout;
}

export const mergeBase = () => git(['merge-base', 'HEAD', 'origin/main']).toString().trim();

export const changedSuites = (base) => git(['diff', '--name-status', '--no-renames', base, '--', SUITES]).toString();

function blobs(base, paths) {
  const found = new Map();
  if (!paths.length) return found;
  const out = git(['cat-file', '--batch'], paths.map((path) => `${base}:${path}\n`).join(''));
  let at = 0;
  for (const path of paths) {
    const end = out.indexOf(10, at), size = out.subarray(at, end).toString().match(/^[0-9a-f]+ blob (\d+)$/)?.[1];
    at = end + 1;
    if (size === undefined) continue;
    found.set(path, out.subarray(at, at + Number(size)).toString('utf8'));
    at += Number(size) + 1;
  }
  return found;
}

export function heldAtBase(base, scope) {
  const dirs = scope.crates.map((crate) => [crate.name, posix.relative(scope.root, crate.dir)]).filter(([, dir]) => dir && !dir.startsWith('..'));
  const listed = dirs.length ? git(['ls-tree', '-r', '--name-only', '-z', base, '--', ...dirs.map(([, dir]) => `${dir}/src`)]).toString().split('\0').filter((path) => path.endsWith('.rs')) : [];
  const sources = blobs(base, [...dirs.map(([, dir]) => `${dir}/Cargo.toml`), ...listed]);
  const wired = dirs.flatMap(([, dir]) => wiredSuites(sources.get(`${dir}/Cargo.toml`) ?? '', dir));
  const tests = dirs.flatMap(([crate, dir]) => listed.filter((path) => path.startsWith(`${dir}/src/`)).flatMap((file) => testNames(sources.get(file) ?? '').map((name) => ({ crate, name, file }))));
  return { wired, tests };
}
