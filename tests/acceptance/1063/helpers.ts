import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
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

export const AC = '#1063.516aaea8';

export const TOOLCHAIN = 'rust@1.99.1';
export const TARGET_TRIPLE = 'wasm32-unknown-unknown';
export const SOURCE_PATHS = ['Cargo.toml', 'src/lib.rs', 'src/rules.rs'] as const;
export const LOCKFILE = 'Cargo.lock';
export const COMMAND = [
  'cargo', 'rustc', '--locked', '--release', '--target', TARGET_TRIPLE, '--',
  '-C', 'link-arg=--initial-memory=131072', '-C', 'link-arg=--max-memory=131072', '-C', 'link-arg=-zstack-size=16384',
];
export const PLANTED_LINE = '    x ^= x >> 7;';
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
  const dir = mkdtempSync(join(tmpdir(), 'deep-1063-'));
  const home = join(dir, 'home');
  mkdirSync(home);
  boxes.push(dir);
  const real = homedir();
  const env: NodeJS.ProcessEnv = {
    ...process.env, ...CARGO_ENV, HOME: home,
    CARGO_HOME: process.env['CARGO_HOME'] ?? join(real, '.cargo'),
    RUSTUP_HOME: process.env['RUSTUP_HOME'] ?? join(real, '.rustup'),
  };
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_COMMON_DIR']) delete env[k];
  return { dir, home, env };
}
afterAll(() => { for (const dir of boxes.splice(0)) rmSync(dir, { recursive: true, force: true }); });

export function configureMacOnly(box: Box): void {
  mkdirSync(join(box.home, '.deepbuild'), { recursive: true });
  writeFileSync(join(box.home, '.deepbuild', 'rebuild-hosts.json'), `${JSON.stringify({ hosts: ['macos-arm64'] })}\n`);
}

const FIXTURE = join(HERE, 'fixture');
const CRATE_FILES = [...SOURCE_PATHS, LOCKFILE];

function copyCrate(to: string): void {
  for (const f of CRATE_FILES) {
    mkdirSync(dirname(join(to, f)), { recursive: true });
    copyFileSync(join(FIXTURE, f), join(to, f));
  }
}
function plantLine(crate: string): void {
  const file = join(crate, 'src', 'rules.rs');
  const lines = readFileSync(file, 'utf8').split('\n');
  const at = lines.findIndex((l) => l.trim() === 'x ^= x << 5;');
  expect(at, 'rules.rs holds the line the planted line follows').toBeGreaterThan(0);
  lines.splice(at + 1, 0, PLANTED_LINE);
  writeFileSync(file, lines.join('\n'));
}

const GIT_ENV = { PATH: process.env['PATH'] ?? '/usr/bin:/bin', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid', GIT_COMMITTER_NAME: 'fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid', GIT_AUTHOR_DATE: '2026-01-01T00:00:00Z', GIT_COMMITTER_DATE: '2026-01-01T00:00:00Z' };
function git(cwd: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', env: { ...GIT_ENV, HOME: cwd } });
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
  const dir = mkdtempSync(join(tmpdir(), 'deep-1063-build-'));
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

export const sourceOf = (): JsonObject => ({
  paths: [...SOURCE_PATHS], build: { toolchain: TOOLCHAIN, lockfile: LOCKFILE, target: TARGET_TRIPLE, command: [...COMMAND] },
});

export const JOB = join(REPO, 'scripts', 'rebuild.mjs');
export interface JobRun { status: number | null; stdout: string; stderr: string }
export function runJob(box: Box, claim: Claim, item: string, role: string, source: JsonObject): JobRun {
  expect(existsSync(JOB), 'the runner job\'s entry point scripts/rebuild.mjs exists').toBe(true);
  const input = `${JSON.stringify({ repo: claim.repo, commit: claim.commit, item, role, source })}\n`;
  const r = spawnSync(process.execPath, [JOB], { cwd: REPO, env: box.env, input, encoding: 'utf8', maxBuffer: 256 * MIB, timeout: JOB_TIMEOUT, killSignal: 'SIGKILL' });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

const LOGIC_BIN = 'deep-logic';
let binsDir = '';
let builtLogic: { bin: string; error: string } | undefined;
export function logicBin(): string {
  if (!builtLogic) {
    if (!binsDir) binsDir = mkdtempSync(join(tmpdir(), 'deep-1063-bins-'));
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

export interface Provenance { verdict: string; failures: JsonObject[]; raw: JsonObject }
export function provenance(box: Box, call: JsonObject): Provenance {
  const what = `${LOGIC_BIN} provenance`;
  const run = spawnSync(logicBin(), [], { cwd: REPO, env: box.env, input: `${JSON.stringify({ call: 'provenance', ...call })}\n`, encoding: 'utf8', maxBuffer: 256 * MIB, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const stdout = run.stdout ?? '';
  expect(run.status, `${what} exits 0; stdout: ${stdout.slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = stdout.split('\n').filter(Boolean);
  expect(lines.length, `${what}: one reply`).toBe(1);
  const r = obj(JSON.parse(lines[0]!) as JsonValue, `${what}: reply`);
  expect(r['ok'], `logic.provenance ran: ${show(r)}`).toBe(true);
  expect(r['kind'], 'the reply is logic.provenance').toBe('logic.provenance');
  const verdict = str(r['verdict'], 'logic.provenance verdict');
  expect(VERDICTS, 'the verdict is one of the five').toContain(verdict);
  return { verdict, raw: r, failures: arr(r['failures'] ?? [], 'failures').map((f, i) => obj(f, `failures[${i}]`)) };
}

export const HOST_ITEM = 'rules';
export const BOT_ITEM = 'bot';
export const PACK = 'fixture';
export const PROVIDER = 'rules';
export const LIBRARY = 'rules_lib@1.0.0';

export interface Planted { role: string; item: string; call: (clean: string, planted: string, source: JsonObject) => { piece: JsonObject; extra: JsonObject } }

const hostItem = (clean: string, params: JsonObject = {}): JsonObject => ({
  kind: 'logic@1', params: { program: clean, writes: { n: { type: 'i32' }, save: { type: 'i32' } }, ...params },
});
export function pieceWith(items: JsonObject, modules: Buffer[]): JsonObject {
  return { seed: 1063, items, assets: Object.fromEntries(modules.map((m) => [sha256(m), m.toString('base64')])) };
}

export const PLANTED: Planted[] = [
  {
    role: 'library', item: HOST_ITEM,
    call: (clean, planted, source) => ({
      piece: { [HOST_ITEM]: hostItem(clean, { links: [{ name: LIBRARY, asset: planted, source }] }) },
      extra: {},
    }),
  },
  {
    role: 'bot', item: BOT_ITEM,
    call: (clean, planted, source) => ({
      piece: { [HOST_ITEM]: hostItem(clean) },
      extra: { playtest: { bots: [{ logic: { program: planted, source, reads: [], plays: {} } }] } },
    }),
  },
  {
    role: 'provider', item: HOST_ITEM,
    call: (clean, planted, source) => ({
      piece: { [HOST_ITEM]: hostItem(clean, { assets: [{ gen: `${PACK}.${PROVIDER}`, params: {} }] }) },
      extra: {
        packs: [{
          name: PACK, version: '1.0.0',
          providers: { [PROVIDER]: { program: planted, source, params: {}, out: { data: { layout: 'table.layout@1', max_bytes: 4096 } } } },
        }],
      },
    }),
  },
  {
    role: 'migration', item: HOST_ITEM,
    call: (clean, planted, source) => ({
      piece: {
        [HOST_ITEM]: hostItem(clean, {
          saves: {
            request: 'save',
            migrate: [{ from: { layout: sha256('old layout'), content: sha256('old content'), modules: sha256('old modules') }, by: planted, source }],
          },
        }),
      },
      extra: {},
    }),
  },
];

export function plantedCall(p: Planted, clean: Buffer, planted: Buffer, claim: Claim): JsonObject {
  const { piece, extra } = p.call(sha256(clean), sha256(planted), sourceOf());
  return { piece: pieceWith(piece, [clean, planted]), claim: { repo: claim.repo, commit: claim.commit }, ...extra };
}
