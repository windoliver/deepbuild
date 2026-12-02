import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const MIB = 1024 * 1024;
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const CARGO_ENV: NodeJS.ProcessEnv = {
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}${delimiter}${process.env['PATH'] ?? ''}` } : {}),
};

export const TIMEOUT = 3_600_000;
const JOB_TIMEOUT = 3_300_000;

export const AC = { 1: '#932.891b5c57', 2: '#932.99a25874', 3: '#932.f410b4df', 4: '#932.2bab5fe1', 5: '#932.d7acd668' } as const;

export const ITEM = 'rules';
export const ROLE = 'logic';
export const TOOLCHAIN = 'rust@1.99.1';
export const MOVED_TOOLCHAIN = 'rust@1.99.0';
export const TARGET_TRIPLE = 'wasm32-unknown-unknown';
export const SOURCE_PATHS = ['Cargo.toml', 'src/lib.rs', 'src/rules.rs'] as const;
export const LOCKFILE = 'Cargo.lock';
export const COMMAND = [
  'cargo', 'rustc', '--locked', '--release', '--target', TARGET_TRIPLE, '--',
  '-C', 'link-arg=--initial-memory=131072', '-C', 'link-arg=--max-memory=131072', '-C', 'link-arg=-zstack-size=16384',
];
export const PLANTED_LINE = '    x ^= x >> 7;';
export const MAC = { os: 'macos', arch: 'aarch64' } as const;
export const LINUX = { os: 'linux', arch: 'x86_64' } as const;
export const VERDICTS = ['PASS', 'FAIL', 'INVALID', 'BLOCKED', 'INCONCLUSIVE'];

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };
export function prebuild(fn: () => void): void { beforeAll(() => { try { fn(); } catch { return; } }, TIMEOUT); }

export function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export const show = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 1500) ?? 'undefined';
export function obj(value: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(value), `${what} is an object, got ${show(value)}`).toBe(true);
  return value as JsonObject;
}
export function arr(value: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(value), `${what} is an array, got ${show(value)}`).toBe(true);
  return value as JsonValue[];
}
export function str(value: JsonValue | undefined, what: string): string {
  expect(typeof value, `${what} is a string, got ${show(value)}`).toBe('string');
  return value as string;
}
export const sha256 = (bytes: Buffer | string): string => createHash('sha256').update(bytes).digest('hex');

export function onReferenceMac(): void {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') blocked(`the reference Mac is macOS arm64; this host is ${process.platform}/${process.arch}`);
}

export interface Box { dir: string; home: string; env: NodeJS.ProcessEnv }
const boxes: string[] = [];
export function sandbox(): Box {
  const dir = mkdtempSync(join(tmpdir(), 'deep-932-'));
  const home = join(dir, 'home');
  mkdirSync(home);
  boxes.push(dir);
  const real = homedir();
  const env: NodeJS.ProcessEnv = {
    ...process.env, ...CARGO_ENV, HOME: home,
    DOCKER_CONFIG: process.env['DOCKER_CONFIG'] ?? join(real, '.docker'),
    CARGO_HOME: process.env['CARGO_HOME'] ?? join(real, '.cargo'),
    RUSTUP_HOME: process.env['RUSTUP_HOME'] ?? join(real, '.rustup'),
  };
  return { dir, home, env };
}
afterAll(() => { for (const dir of boxes.splice(0)) rmSync(dir, { recursive: true, force: true }); });

const FIXTURE = join(HERE, 'fixture');
const CRATE_FILES = [...SOURCE_PATHS, LOCKFILE];

function copyCrate(to: string): void {
  for (const f of CRATE_FILES) {
    mkdirSync(dirname(join(to, f)), { recursive: true });
    copyFileSync(join(FIXTURE, f), join(to, f));
  }
}
export function plantLine(crate: string): void {
  const file = join(crate, 'src', 'rules.rs');
  const lines = readFileSync(file, 'utf8').split('\n');
  const at = lines.findIndex((l) => l.trim() === 'x ^= x << 5;');
  expect(at, 'rules.rs holds the line the planted line follows').toBeGreaterThan(0);
  lines.splice(at + 1, 0, PLANTED_LINE);
  writeFileSync(file, lines.join('\n'));
}

function git(cwd: string, args: string[]): string {
  const r = spawnSync('git', args, {
    cwd, encoding: 'utf8',
    env: { PATH: process.env['PATH'] ?? '/usr/bin:/bin', HOME: cwd, GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid', GIT_COMMITTER_NAME: 'fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid', GIT_AUTHOR_DATE: '2026-01-01T00:00:00Z', GIT_COMMITTER_DATE: '2026-01-01T00:00:00Z' },
  });
  expect(r.status, `git ${args.join(' ')}: ${r.stderr}`).toBe(0);
  return r.stdout.trim();
}

export interface Claim { repo: string; commit: string }
export function claimRepo(box: Box): Claim {
  const repo = join(box.home, 'claim');
  mkdirSync(repo, { recursive: true });
  copyCrate(repo);
  git(repo, ['init', '-q', '-b', 'main']);
  git(repo, ['add', '--', ...CRATE_FILES]);
  git(repo, ['commit', '-q', '-m', 'fixture crate']);
  return { repo, commit: git(repo, ['rev-parse', 'HEAD']) };
}
export const fileAtCommit = (claim: Claim, path: string): Buffer =>
  spawnSync('git', ['show', `${claim.commit}:${path}`], { cwd: claim.repo, maxBuffer: 16 * MIB }).stdout as Buffer;

function pinnedToolchainBin(): string {
  const rustupHome = process.env['RUSTUP_HOME'] ?? join(homedir(), '.rustup');
  const bin = join(rustupHome, 'toolchains', '1.99.1-aarch64-apple-darwin', 'bin');
  if (!existsSync(join(bin, 'cargo'))) blocked(`rustup has no 1.99.1-aarch64-apple-darwin toolchain here: run rustup toolchain install 1.99.1 --target ${TARGET_TRIPLE}`);
  return bin;
}
const built = new Map<string, Buffer>();
export function moduleOf(planted: boolean): Buffer {
  const key = planted ? 'planted' : 'clean';
  const have = built.get(key);
  if (have) return have;
  const bin = pinnedToolchainBin();
  const dir = mkdtempSync(join(tmpdir(), 'deep-932-build-'));
  try {
    const crate = join(dir, 'crate');
    copyCrate(crate);
    if (planted) plantLine(crate);
    mkdirSync(join(dir, 'home'));
    const r = spawnSync(join(bin, 'cargo'), COMMAND.slice(1), {
      cwd: crate, encoding: 'utf8', maxBuffer: 64 * MIB,
      env: { PATH: `${bin}${delimiter}/usr/bin${delimiter}/bin`, HOME: join(dir, 'home'), CARGO_HOME: join(dir, 'home', '.cargo'), CARGO_NET_OFFLINE: 'true' },
    });
    if (r.status !== 0) blocked(`the fixture crate didn't build with ${TOOLCHAIN} for ${TARGET_TRIPLE}: ${(r.stderr ?? '').slice(-3000)}`);
    const release = join(crate, 'target', TARGET_TRIPLE, 'release');
    const wasm = readdirSync(release).filter((f) => f.endsWith('.wasm'));
    expect(wasm.length, `one module in ${release}`).toBe(1);
    const bytes = readFileSync(join(release, wasm[0]!));
    new WebAssembly.Module(bytes);
    built.set(key, bytes);
    return bytes;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export const sourceOf = (toolchain = TOOLCHAIN): JsonObject => ({
  paths: [...SOURCE_PATHS], build: { toolchain, lockfile: LOCKFILE, target: TARGET_TRIPLE, command: [...COMMAND] },
});
export function pieceOf(bytes: Buffer, source: JsonObject | null): JsonObject {
  const sha = sha256(bytes);
  return {
    seed: 932,
    items: { [ITEM]: { kind: 'logic@1', params: { program: sha, writes: { n: { type: 'i32' } }, ...(source ? { source } : {}) } } },
    assets: { [sha]: bytes.toString('base64') },
  };
}

export const JOB = join(REPO, 'scripts', 'rebuild.mjs');
export type Host = 'macos-arm64' | 'linux-x86_64';
export type JobPlanted = 'rebuild_ignores_key' | 'build_path_section' | 'key_drops_toolchain';
export interface JobLine { host: JsonObject; state: string; build_key: string; receipt: JsonObject | null; ask: JsonValue }
export interface JobRun { status: number | null; stdout: string; stderr: string; lines: JobLine[] }

export function configureHosts(box: Box, hosts: Host[]): void {
  mkdirSync(join(box.home, '.deepbuild'), { recursive: true });
  writeFileSync(join(box.home, '.deepbuild', 'rebuild-hosts.json'), `${JSON.stringify({ hosts })}\n`);
}

export function runJob(box: Box, claim: Claim, source: JsonObject, opts: { planted?: JobPlanted } = {}): JobRun {
  expect(existsSync(JOB), 'the runner job\'s entry point scripts/rebuild.mjs exists').toBe(true);
  const args = [JOB, ...(opts.planted ? ['--planted', opts.planted] : [])];
  const input = `${JSON.stringify({ repo: claim.repo, commit: claim.commit, item: ITEM, role: ROLE, source })}\n`;
  const r = spawnSync(process.execPath, args, { cwd: REPO, env: box.env, input, encoding: 'utf8', maxBuffer: 256 * MIB, timeout: JOB_TIMEOUT, killSignal: 'SIGKILL' });
  const stdout = r.stdout ?? '';
  const what = `node scripts/rebuild.mjs ${args.slice(1).join(' ')} (exit ${r.status}; stderr: ${(r.stderr ?? '').slice(-2000)})`;
  const lines = stdout.split('\n').filter(Boolean).map((l, i) => {
    const o = obj(JSON.parse(l) as JsonValue, `${what}: line ${i}`);
    return {
      host: obj(o['host'], `${what}: line ${i}.host`), state: str(o['state'], `${what}: line ${i}.state`),
      build_key: str(o['build_key'], `${what}: line ${i}.build_key`), receipt: isObject(o['receipt']) ? o['receipt'] : null, ask: o['ask'] ?? null,
    };
  });
  return { status: r.status, stdout, stderr: r.stderr ?? '', lines };
}
export function lineFor(run: JobRun, host: { os: string; arch: string }): JobLine {
  const found = run.lines.filter((l) => l.host['os'] === host.os && l.host['arch'] === host.arch);
  expect(found.length, `the job answers one line for ${host.os}/${host.arch}: ${run.stdout.slice(0, 2000)} ${run.stderr.slice(-1500)}`).toBe(1);
  return found[0]!;
}

export const storeDir = (box: Box): string => join(box.home, '.deepbuild', 'rebuilds');
export function receiptsUnder(box: Box, key: string): { file: string; receipt: JsonValue; stamp: string }[] {
  const dir = join(storeDir(box), key);
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => {
    const file = join(dir, f);
    const bytes = readFileSync(file);
    return { file, receipt: JSON.parse(bytes.toString('utf8')) as JsonValue, stamp: `${sha256(bytes)}@${statSync(file).mtimeMs}` };
  });
}
export const moduleFile = (box: Box, sha: string): string => join(storeDir(box), 'modules', `${sha}.wasm`);

const LOGIC_BIN = 'deep-logic';
export type LogicPlanted = 'provenance_passes_sourceless';
let binsDir = '';
let builtLogic: { bin: string; error: string } | undefined;
export function logicBin(): string {
  if (!builtLogic) {
    if (!binsDir) binsDir = mkdtempSync(join(tmpdir(), 'deep-932-bins-'));
    const bin = join(binsDir, LOGIC_BIN);
    const run = spawnSync('cargo', ['build', '--locked', '--bin', LOGIC_BIN], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...CARGO_ENV } });
    const error = run.error ? `cargo could not run: ${run.error.message}` : run.status !== 0 ? `cargo build --locked --bin ${LOGIC_BIN} failed:\n${(run.stderr ?? '').slice(-4000)}` : '';
    if (error === '') copyFileSync(join(TARGET, 'debug', LOGIC_BIN), bin);
    builtLogic = { bin, error };
  }
  expect(builtLogic.error, `${LOGIC_BIN} builds on this Mac`).toBe('');
  return builtLogic.bin;
}
afterAll(() => { if (binsDir) rmSync(binsDir, { recursive: true, force: true }); binsDir = ''; builtLogic = undefined; });

export function logic(box: Box, calls: JsonObject[], planted?: LogicPlanted): JsonObject[] {
  const args = planted ? ['--planted', planted] : [];
  const what = `${LOGIC_BIN} ${args.join(' ')}`;
  const run = spawnSync(logicBin(), args, { cwd: REPO, env: box.env, input: calls.map((c) => JSON.stringify(c)).join('\n') + '\n', encoding: 'utf8', maxBuffer: 256 * MIB, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const stdout = run.stdout ?? '';
  expect(run.status, `${what} exits 0; stdout: ${stdout.slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = stdout.split('\n').filter(Boolean);
  expect(lines.length, `${what}: one reply per call`).toBe(calls.length);
  return lines.map((l, i) => obj(JSON.parse(l) as JsonValue, `${what}: reply ${i}`));
}

export interface Provenance { verdict: string; failures: JsonObject[]; refusals: JsonObject[]; ask: JsonValue; differs: JsonValue; raw: JsonObject }
export function provenance(box: Box, piece: JsonObject, claim: Claim, opts: { receipts?: JsonObject[]; planted?: LogicPlanted } = {}): Provenance {
  const call: JsonObject = { call: 'provenance', piece, claim: { repo: claim.repo, commit: claim.commit, ...(opts.receipts ? { receipts: opts.receipts } : {}) } };
  const [reply] = logic(box, [call], opts.planted);
  const r = reply!;
  expect(r['ok'], `logic.provenance ran: ${show(r)}`).toBe(true);
  expect(r['kind'], 'the reply is logic.provenance').toBe('logic.provenance');
  const verdict = str(r['verdict'], 'logic.provenance verdict');
  expect(VERDICTS, 'the verdict is one of the five').toContain(verdict);
  return {
    verdict, ask: r['ask'] ?? null, differs: r['differs'] ?? null, raw: r,
    failures: arr(r['failures'] ?? [], 'failures').map((f, i) => obj(f, `failures[${i}]`)),
    refusals: arr(r['refusals'] ?? [], 'refusals').map((f, i) => obj(f, `refusals[${i}]`)),
  };
}

export const PIN_FILE = join(REPO, 'scripts', 'lane-x86.json');
export function needLinuxHost(): void {
  const pin = JSON.parse(readFileSync(PIN_FILE, 'utf8')) as { image: string; digest: string };
  const ref = `${pin.image}@${pin.digest}`;
  const info = spawnSync('docker', ['info', '--format', '{{.ServerVersion}}'], { encoding: 'utf8', timeout: 60_000 });
  if (info.status !== 0) blocked('the Linux x86_64 host is the linux/amd64 container lane (#1983) and Docker is unreachable: start it (colima start)');
  const has = spawnSync('docker', ['image', 'inspect', '--platform', 'linux/amd64', '--format', '{{.Architecture}}', ref], { encoding: 'utf8', timeout: 60_000 });
  if (has.status !== 0 || has.stdout.trim() !== 'amd64') blocked(`the Linux x86_64 host has no linux/amd64 image of the pin and this suite pulls nothing: run docker pull --platform linux/amd64 ${ref}`);
}
