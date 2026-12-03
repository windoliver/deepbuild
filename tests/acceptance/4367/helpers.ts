import { spawnSync } from 'node:child_process';
import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { availableParallelism, loadavg } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const HERE = fileURLToPath(new URL('./', import.meta.url));
export const MINUTE = 60_000;
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const targetDir = (): string => (process.env.CARGO_TARGET_DIR ? resolve(REPO, process.env.CARGO_TARGET_DIR) : join(REPO, 'target'));
export const OWN = join(targetDir(), 'acceptance-4367');
const SHARED_TARGET = join(OWN, 'target');
const CARGO_PATHS = ['Cargo.toml', 'Cargo.lock', 'rust-toolchain.toml', 'crates', 'vendor', 'adapters'];

export const tilde = (text: string): string => (process.env.HOME ? text.split(process.env.HOME).join('~') : text);
export const loadNow = (): string => loadavg().map((n) => n.toFixed(1)).join(' ');
export const overloaded = (): boolean => loadavg()[0]! > availableParallelism();

export function toolEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
  if (existsSync(RUSTUP_BIN)) env.PATH = `${RUSTUP_BIN}:${env.PATH ?? ''}`;
  return { ...env, CARGO_TERM_COLOR: 'never', ...extra };
}

export interface Ran { status: number | null; out: string; ms: number }
export function run(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv = toolEnv(), input?: string): Ran {
  const started = performance.now();
  const result = spawnSync(command, args, { cwd, env, input, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 40 * MINUTE });
  const ms = performance.now() - started;
  if (result.error || result.status === null) throw Error(`BLOCKED: ${command} ${args.join(' ')} did not run to its end: ${result.error?.message ?? result.signal}`);
  return { status: result.status, out: tilde(`${result.stdout}${result.stderr}`).slice(-4000), ms };
}
export const shown = (command: string, ran: Ran): string => `$ ${command}\nexit ${ran.status}\n${ran.out}`;

export function mergeBase(): string {
  const ran = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, env: toolEnv(), encoding: 'utf8' });
  if (ran.status !== 0) throw Error(`BLOCKED: git merge-base HEAD origin/main failed: ${ran.stderr}`);
  return ran.stdout.trim();
}

export function exportMergeBase(): string {
  const base = mergeBase();
  const src = join(OWN, `base-${base.slice(0, 12)}`);
  if (existsSync(join(src, '.exported'))) return src;
  rmSync(src, { recursive: true, force: true });
  mkdirSync(src, { recursive: true });
  const tar = `${src}.tar`;
  const archived = spawnSync('git', ['archive', '--format=tar', '-o', tar, base, ...CARGO_PATHS], { cwd: REPO, env: toolEnv(), encoding: 'utf8' });
  if (archived.status !== 0) throw Error(`BLOCKED: git archive ${base} failed: ${archived.stderr}`);
  const unpacked = spawnSync('tar', ['-xf', tar, '-C', src], { encoding: 'utf8' });
  rmSync(tar, { force: true });
  if (unpacked.status !== 0) throw Error(`BLOCKED: unpacking ${base} failed: ${unpacked.stderr}`);
  writeFileSync(join(src, '.exported'), base);
  return src;
}

export interface Build { ok: boolean; shown: string; bin: string; ms: number }
export function cargoBuild(cwd: string, args: string[], binName: string, keepAs: string): Build {
  const command = `cargo ${args.join(' ')}`;
  const ran = run('cargo', args, cwd, toolEnv({ CARGO_TARGET_DIR: SHARED_TARGET }));
  const bin = join(OWN, keepAs);
  if (ran.status !== 0) return { ok: false, shown: shown(`${command} (in ${relative(REPO, cwd) || 'the checkout'})`, ran), bin, ms: ran.ms };
  const profile = args.includes('--release') ? 'release' : 'debug';
  copyFileSync(join(SHARED_TARGET, profile, binName), bin);
  return { ok: true, shown: shown(command, ran), bin, ms: ran.ms };
}

export function cleanPackages(cwd: string, packages: string[]): void {
  const args = ['clean', '--release', ...packages.flatMap((name) => ['-p', name])];
  const ran = run('cargo', args, cwd, toolEnv({ CARGO_TARGET_DIR: SHARED_TARGET }));
  if (ran.status !== 0) throw Error(`BLOCKED: cargo ${args.join(' ')} failed\n${ran.out}`);
}

export function strippedSize(bin: string): number {
  const out = `${bin}.stripped`;
  const ran = run('strip', ['-o', out, bin], OWN);
  if (ran.status !== 0) throw Error(`BLOCKED: strip ${tilde(bin)} failed\n${ran.out}`);
  return statSync(out).size;
}

export function startTimer(): string {
  const bin = join(OWN, 'start-timer');
  const ran = run('cc', ['-O2', '-o', bin, join(HERE, 'start-timer.c')], HERE);
  if (ran.status !== 0) throw Error(`BLOCKED: cc start-timer.c failed\n${ran.out}`);
  return bin;
}

export function medianStartAndPeak(timer: string, bin: string, args: string[]): { medianMs: number; peakBytes: number } {
  const ran = run(timer, ['20', '200', bin, ...args], OWN);
  if (ran.status !== 0) throw Error(`BLOCKED: start-timer on ${tilde(bin)} exited ${ran.status}\n${ran.out}`);
  const [medianMs, peakBytes] = ran.out.trim().split(/\s+/).map(Number);
  return { medianMs: medianMs!, peakBytes: peakBytes! };
}

export function generatedRustFiles(): { path: string; text: string }[] {
  const root = join(REPO, 'crates/deep-contracts/src');
  const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : entry.name.endsWith('.rs') ? [join(dir, entry.name)] : []);
  return walk(root)
    .map((path) => ({ path: relative(REPO, path), text: readFileSync(path, 'utf8') }))
    .filter(({ text }) => /^\/\/.*\bgenerated\b/i.test(text.split('\n', 1)[0] ?? ''));
}

function closingBrace(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const c = text[i]!;
    if (c === '/' && text[i + 1] === '/') { i = text.indexOf('\n', i); if (i < 0) return -1; continue; }
    if (c === 'r' && /^r#*"/.test(text.slice(i, i + 8)) && !/\w/.test(text[i - 1] ?? '')) {
      const hashes = /^r(#*)"/.exec(text.slice(i, i + 8))![1]!;
      i = text.indexOf(`"${hashes}`, i + hashes.length + 2) + hashes.length;
      continue;
    }
    if (c === '"') { for (i++; i < text.length && text[i] !== '"'; i++) if (text[i] === '\\') i++; continue; }
    if (c === "'") {
      if (text[i + 1] === '\\') { i = text.indexOf("'", i + 3); continue; }
      if (text[i + 2] === "'") { i += 2; continue; }
      continue;
    }
    if (c === '{') depth++;
    if (c === '}' && --depth === 0) return i;
  }
  return -1;
}

export function serializationBodies(text: string): string[] {
  const bodies: string[] = [];
  for (const match of text.matchAll(/\bfn\s+(?:to_json|write_json)\b/g)) {
    const open = text.indexOf('{', match.index);
    const close = closingBrace(text, open);
    if (open < 0 || close < 0) throw Error(`BLOCKED: no body found for the function at offset ${match.index}`);
    bodies.push(text.slice(match.index, close + 1));
  }
  return bodies;
}

export function repeatedLines(file: string, line: string, count: number): string {
  writeFileSync(file, `${line}\n`.repeat(count));
  return file;
}

export function timeRoundtrip(bin: string, schema: string, input: string): { ms: number; status: number | null } {
  const fd = openSync(input, 'r');
  try {
    const started = performance.now();
    const ran = spawnSync(bin, ['roundtrip', schema], { stdio: [fd, 'ignore', 'pipe'], timeout: 10 * MINUTE });
    return { ms: performance.now() - started, status: ran.status };
  } finally {
    closeSync(fd);
  }
}

export const compactFixture = (schema: string): string =>
  JSON.stringify(JSON.parse(readFileSync(join(REPO, 'packages/contracts/fixtures', schema, '01.json'), 'utf8')));
