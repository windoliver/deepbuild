import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const NAME = 'acceptance-3236-redraft-4688';
const TARGET = join(REPO, 'target', NAME);
const BUILD = join(TARGET, 'build');
const BIN = 'acceptance-3236-redraft-4688-probe';
const DEPS_HERE = 'path = "../../../../crates/';
const DEPS_COPY = 'path = "../../../crates/';

const tail = (text: string | null | undefined, n = 2000): string => String(text ?? '').slice(-n);

interface Report {
  ok: boolean;
  reps: number;
  ms: number;
  text: string;
  stops: number;
  blocked: string;
}

function asReport(read: unknown): Report | null {
  if (typeof read !== 'object' || read === null) return null;
  const o = read as Record<string, unknown>;
  const num = (k: string): number => {
    const v = o[k];
    return typeof v === 'number' ? v : Number.NaN;
  };
  const str = (k: string): string => {
    const v = o[k];
    return typeof v === 'string' ? v : '';
  };
  return { ok: o['ok'] === true, reps: num('reps'), ms: num('ms'), text: str('text'), stops: num('stops'), blocked: str('blocked') };
}

function put(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  if (!existsSync(path) || readFileSync(path, 'utf8') !== text) writeFileSync(path, text);
}

function lay(root: string): string {
  const to = join(root, 'target', NAME, 'probe');
  const manifest = readFileSync(join(HERE, 'probe', 'Cargo.toml'), 'utf8');
  if (!manifest.includes(DEPS_HERE)) throw Error(`BLOCKED: probe/Cargo.toml no longer reaches the crates as ${DEPS_HERE}`);
  put(join(to, 'Cargo.toml'), manifest.replaceAll(DEPS_HERE, DEPS_COPY));
  put(join(to, 'src', 'main.rs'), readFileSync(join(HERE, 'probe', 'src', 'main.rs'), 'utf8'));
  if (!existsSync(join(to, 'Cargo.lock'))) put(join(to, 'Cargo.lock'), readFileSync(join(root, 'Cargo.lock'), 'utf8'));
  return join(to, 'Cargo.toml');
}

function build(root: string, flags: string[], out: string): string {
  let manifest: string;
  try {
    manifest = lay(root);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  const args = ['build', '--release', '--quiet', '--manifest-path', manifest, '--target-dir', BUILD, ...flags];
  const made = spawnSync('cargo', args, {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, RUSTC_WRAPPER: '' },
    maxBuffer: 1 << 26,
    // deadline: one cold release build of the probe and the canvas crates it reaches
    timeout: 480_000,
    killSignal: 'SIGKILL',
  });
  if (made.error) return `BLOCKED: cargo ${args.join(' ')} did not run: ${made.error.message}`;
  if (made.status !== 0) return `BLOCKED: the probe does not build in ${root} (cargo ${args.join(' ')} exited ${made.status ?? made.signal}): ${tail(made.stderr)}`;
  const binary = join(BUILD, 'release', BIN);
  if (!existsSync(binary)) return `BLOCKED: the build left no ${binary}`;
  mkdirSync(dirname(out), { recursive: true });
  copyFileSync(binary, out);
  return '';
}

export function headProbe(): { binary: string; error: string } {
  const binary = join(TARGET, 'bin', 'head');
  const error = build(REPO, [], binary);
  return { binary: error ? '' : binary, error };
}

export function mergeBase(): { sha: string; error: string } {
  const read = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], {
    cwd: REPO,
    encoding: 'utf8',
    // deadline: git answers a merge-base question in well under a second
    timeout: 60_000,
  });
  const sha = String(read.stdout ?? '').trim();
  if (read.status !== 0 || !/^[0-9a-f]{40}$/.test(sha)) return { sha: '', error: `BLOCKED: no merge base to compare with (git merge-base HEAD origin/main): ${tail(read.stderr)}` };
  return { sha, error: '' };
}

export function baseProbe(sha: string): { binary: string; error: string } {
  const dir = join(REPO, 'target', `${NAME}-base`, sha.slice(0, 12));
  const done = join(dir, '.exported');
  if (!existsSync(done)) {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const tar = join(dir, '..', `${sha.slice(0, 12)}.tar`);
    const archived = spawnSync('git', ['archive', '--format=tar', '-o', tar, sha], {
      cwd: REPO,
      encoding: 'utf8',
      // deadline: exporting one commit's tree to a tar file
      timeout: 300_000,
    });
    if (archived.status !== 0) return { binary: '', error: `BLOCKED: git archive ${sha} failed: ${tail(archived.stderr)}` };
    const unpacked = spawnSync('tar', ['-xf', tar, '-C', dir], {
      encoding: 'utf8',
      // deadline: unpacking that tar file
      timeout: 300_000,
    });
    rmSync(tar, { force: true });
    if (unpacked.status !== 0) return { binary: '', error: `BLOCKED: unpacking the merge base ${sha} failed: ${tail(unpacked.stderr)}` };
    writeFileSync(done, sha);
  }
  const binary = join(TARGET, 'bin', `base-${sha.slice(0, 12)}`);
  const error = build(dir, ['--no-default-features'], binary);
  return { binary: error ? '' : binary, error };
}

export function probe(binary: string, mode: string, ms: number): Report {
  const shown = `${BIN} ${mode} ${ms}`;
  const ran = spawnSync(binary, [mode, String(ms)], {
    cwd: REPO,
    encoding: 'utf8',
    maxBuffer: 1 << 24,
    // deadline: one timed run of the probe lasts about its target time plus building its document
    timeout: 120_000,
    killSignal: 'SIGKILL',
  });
  if (ran.error) throw Error(`BLOCKED: ${shown} did not run: ${ran.error.message}`);
  if (ran.status !== 0) throw Error(`BLOCKED: ${shown} exited ${ran.status ?? ran.signal}: ${tail(ran.stderr)}`);
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(String(ran.stdout).trim().split('\n').at(-1) ?? '');
  } catch {
    parsed = null;
  }
  const report = asReport(parsed);
  if (!report) throw Error(`BLOCKED: ${shown} printed no report: ${tail(ran.stdout, 500)}`);
  if (!report.ok) throw Error(`BLOCKED: ${shown}: ${report.blocked}`);
  if (!(report.reps > 0) || !(report.ms > 0)) throw Error(`BLOCKED: ${shown} reported ${report.reps} repetitions in ${report.ms} ms`);
  return report;
}
