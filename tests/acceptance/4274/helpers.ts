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
const BUILD_TIMEOUT = 5_400_000;
const JOB_TIMEOUT = 3_300_000;

export const AC = { 1: '#4274.35459032', 2: '#4274.b1c53e03' } as const;

export const ITEM = 'rules';
export const KIND = 'logic.provenance';
const TOOLCHAIN = 'rust@1.99.1';
const TARGET_TRIPLE = 'wasm32-unknown-unknown';
const SOURCE_PATHS = ['Cargo.toml', 'src/lib.rs', 'src/rules.rs'];
const LOCKFILE = 'Cargo.lock';
const COMMAND = [
  'cargo', 'rustc', '--locked', '--release', '--target', TARGET_TRIPLE, '--',
  '-C', 'link-arg=--initial-memory=131072', '-C', 'link-arg=--max-memory=131072', '-C', 'link-arg=-zstack-size=16384',
];
const PLANTED_LINE = '    x ^= x >> 7;';
export const MAC = { os: 'macos', arch: 'aarch64' } as const;
export const LINUX = { os: 'linux', arch: 'x86_64' } as const;

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };

export function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export const show = (v: JsonValue | undefined, n = 2000): string => JSON.stringify(v)?.slice(0, n) ?? 'undefined';
function obj(value: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(value), `${what} is an object, got ${show(value)}`).toBe(true);
  return value as JsonObject;
}
function arr(value: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(value), `${what} is an array, got ${show(value)}`).toBe(true);
  return value as JsonValue[];
}
export const sha256 = (bytes: Buffer | string): string => createHash('sha256').update(bytes).digest('hex');

export function onReferenceMac(): void {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') blocked(`the reference Mac is macOS arm64; this host is ${process.platform}/${process.arch}`);
}

export function needLinuxHost(): void {
  const pin = JSON.parse(readFileSync(join(REPO, 'scripts', 'lane-x86.json'), 'utf8')) as { image: string; digest: string };
  const ref = `${pin.image}@${pin.digest}`;
  const info = spawnSync('docker', ['info', '--format', '{{.ServerVersion}}'], { encoding: 'utf8', timeout: 60_000 });
  if (info.status !== 0) blocked('the Linux x86_64 host is the linux/amd64 container lane (#1983) and Docker is unreachable: start it (colima start)');
  const has = spawnSync('docker', ['image', 'inspect', '--platform', 'linux/amd64', '--format', '{{.Architecture}}', ref], { encoding: 'utf8', timeout: 60_000 });
  if (has.status !== 0 || has.stdout.trim() !== 'amd64') blocked(`the Linux x86_64 host has no linux/amd64 image of the pin and this suite pulls nothing: run docker pull --platform linux/amd64 ${ref}`);
}

export interface Box { dir: string; home: string; evidence: string; env: NodeJS.ProcessEnv }
const boxes: string[] = [];
export function sandbox(): Box {
  const dir = mkdtempSync(join(tmpdir(), 'deep-4274-'));
  const home = join(dir, 'home');
  const evidence = join(dir, 'evidence');
  mkdirSync(home);
  mkdirSync(evidence);
  boxes.push(dir);
  const real = homedir();
  const env: NodeJS.ProcessEnv = {
    ...process.env, ...CARGO_ENV, HOME: home,
    DOCKER_CONFIG: process.env['DOCKER_CONFIG'] ?? join(real, '.docker'),
    CARGO_HOME: process.env['CARGO_HOME'] ?? join(real, '.cargo'),
    RUSTUP_HOME: process.env['RUSTUP_HOME'] ?? join(real, '.rustup'),
  };
  return { dir, home, evidence, env };
}
afterAll(() => { for (const dir of boxes.splice(0)) rmSync(dir, { recursive: true, force: true }); });

const FIXTURE = join(REPO, 'tests', 'acceptance', '932', 'fixture');
const CRATE_FILES = [...SOURCE_PATHS, LOCKFILE];

const lockWithoutRepoPatches = (text: string): string =>
  `${text.split(/\n(?=\[\[)/).filter((block) => !block.startsWith('[[patch.unused]]')).join('\n').trimEnd()}\n`;
function copyCrate(to: string): void {
  for (const f of SOURCE_PATHS) {
    mkdirSync(dirname(join(to, f)), { recursive: true });
    copyFileSync(join(FIXTURE, f), join(to, f));
  }
  writeFileSync(join(to, LOCKFILE), lockWithoutRepoPatches(readFileSync(join(FIXTURE, LOCKFILE), 'utf8')));
}
function plantLine(crate: string): void {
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

function pinnedToolchainBin(): string {
  const rustupHome = process.env['RUSTUP_HOME'] ?? join(homedir(), '.rustup');
  const bin = join(rustupHome, 'toolchains', '1.99.1-aarch64-apple-darwin', 'bin');
  if (!existsSync(join(bin, 'cargo'))) blocked(`rustup has no 1.99.1-aarch64-apple-darwin toolchain here: run rustup toolchain install 1.99.1 --target ${TARGET_TRIPLE}`);
  return bin;
}
const modules = new Map<string, Buffer>();
export function moduleOf(planted: boolean): Buffer {
  const key = planted ? 'planted' : 'clean';
  const have = modules.get(key);
  if (have) return have;
  const bin = pinnedToolchainBin();
  const dir = mkdtempSync(join(tmpdir(), 'deep-4274-build-'));
  try {
    const crate = join(dir, 'crate');
    copyCrate(crate);
    if (planted) plantLine(crate);
    mkdirSync(join(dir, 'home'));
    const r = spawnSync(join(bin, 'cargo'), COMMAND.slice(1), {
      cwd: crate, encoding: 'utf8', maxBuffer: 64 * MIB,
      env: { PATH: `${bin}${delimiter}/usr/bin${delimiter}/bin`, HOME: join(dir, 'home'), CARGO_HOME: join(dir, 'home', '.cargo'), CARGO_NET_OFFLINE: 'true' },
    });
    if (r.status !== 0) blocked(`#932's fixture crate didn't build with ${TOOLCHAIN} for ${TARGET_TRIPLE}: ${(r.stderr ?? '').slice(-3000)}`);
    const release = join(crate, 'target', TARGET_TRIPLE, 'release');
    const wasm = readdirSync(release).filter((f) => f.endsWith('.wasm'));
    expect(wasm.length, `one module in ${release}`).toBe(1);
    const bytes = readFileSync(join(release, wasm[0]!));
    modules.set(key, bytes);
    return bytes;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export const sourceOf = (): JsonObject => ({
  paths: [...SOURCE_PATHS], build: { toolchain: TOOLCHAIN, lockfile: LOCKFILE, target: TARGET_TRIPLE, command: [...COMMAND] },
});

export type Host = 'macos-arm64' | 'linux-x86_64';
export function configureHosts(box: Box, hosts: Host[]): void {
  mkdirSync(join(box.home, '.deepbuild'), { recursive: true });
  writeFileSync(join(box.home, '.deepbuild', 'rebuild-hosts.json'), `${JSON.stringify({ hosts })}\n`);
}

export interface JobLine { host: JsonObject; state: string; receipt: JsonObject | null; ask: JsonValue }
export function rebuild(box: Box, claim: Claim): JobLine[] {
  const job = join(REPO, 'scripts', 'rebuild.mjs');
  expect(existsSync(job), 'the runner job scripts/rebuild.mjs exists').toBe(true);
  const input = `${JSON.stringify({ repo: claim.repo, commit: claim.commit, item: ITEM, role: 'logic', source: sourceOf() })}\n`;
  const r = spawnSync(process.execPath, [job], { cwd: REPO, env: box.env, input, encoding: 'utf8', maxBuffer: 256 * MIB, timeout: JOB_TIMEOUT, killSignal: 'SIGKILL' });
  const what = `node scripts/rebuild.mjs (exit ${r.status}; stderr: ${(r.stderr ?? '').slice(-2000)})`;
  return (r.stdout ?? '').split('\n').filter(Boolean).map((l, i) => {
    const o = obj(JSON.parse(l) as JsonValue, `${what}: line ${i}`);
    return { host: obj(o['host'], `${what}: line ${i}.host`), state: String(o['state']), receipt: isObject(o['receipt']) ? o['receipt'] : null, ask: o['ask'] ?? null };
  });
}
export function rebuiltOn(lines: JobLine[], host: { os: string; arch: string }): JobLine {
  const found = lines.filter((l) => l.host['os'] === host.os && l.host['arch'] === host.arch);
  expect(found.length, `the runner job answers one line for ${host.os}/${host.arch}: ${show(lines as never)}`).toBe(1);
  const line = found[0]!;
  if (line.state === 'blocked') blocked(`the runner job can't rebuild on ${host.os}/${host.arch}: ${show(line.ask)}`);
  return line;
}

type Bin = 'deep-show' | 'deep-logic';
const CARGO_ARGS: Record<Bin, string[]> = {
  'deep-show': ['build', '--locked', '-p', 'deep-show', '--bin', 'deep-show'],
  'deep-logic': ['build', '--locked', '-p', 'deep-logic', '--bin', 'deep-logic'],
};
let binsDir = '';
const bins = new Map<Bin, { bin: string; error: string }>();
function build(b: Bin): { bin: string; error: string } {
  const have = bins.get(b);
  if (have) return have;
  if (!binsDir) binsDir = mkdtempSync(join(tmpdir(), 'deep-4274-bins-'));
  const bin = join(binsDir, b);
  const run = spawnSync('cargo', CARGO_ARGS[b], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...CARGO_ENV } });
  const error = run.error ? `cargo could not run: ${run.error.message}` : run.status !== 0 ? `cargo ${CARGO_ARGS[b].join(' ')} failed:\n${(run.stderr ?? '').slice(-4000)}` : '';
  if (error === '') copyFileSync(join(TARGET, 'debug', b), bin);
  const out = { bin, error };
  bins.set(b, out);
  return out;
}
export function useBuilds(list: Bin[], also: () => void = () => undefined): void {
  beforeAll(() => {
    try { for (const b of list) build(b); also(); } catch { return; }
  }, BUILD_TIMEOUT);
  afterAll(() => { if (binsDir) rmSync(binsDir, { recursive: true, force: true }); binsDir = ''; bins.clear(); });
}
function binOf(b: Bin): string {
  const out = build(b);
  expect(out.error, `${b} builds on this Mac`).toBe('');
  return out.bin;
}

export function provenanceAsk(box: Box, program: Buffer, source: JsonObject | null, claim: Claim): string {
  const sha = sha256(program);
  const piece = { seed: 4274, items: { [ITEM]: { kind: 'logic@1', params: { program: sha, writes: { n: { type: 'i32' } }, ...(source ? { source } : {}) } } }, assets: { [sha]: program.toString('base64') } };
  const call = { call: 'provenance', piece, claim: { repo: claim.repo, commit: claim.commit } };
  const r = spawnSync(binOf('deep-logic'), [], { cwd: REPO, env: box.env, input: `${JSON.stringify(call)}\n`, encoding: 'utf8', maxBuffer: 64 * MIB, timeout: 600_000, killSignal: 'SIGKILL' });
  const reply = obj(JSON.parse((r.stdout ?? '').split('\n').find(Boolean) ?? 'null') as JsonValue, `deep-logic's provenance call (stderr: ${(r.stderr ?? '').slice(-1500)})`);
  expect(reply['ok'], `#932's provenance call answers: ${show(reply)}`).toBe(true);
  expect(typeof reply['ask'], `#932's provenance call gives one ask: ${show(reply)}`).toBe('string');
  return reply['ask'] as string;
}

const ulid = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
const DOC = ulid('01JB4274D', 1);
const CLAIM = `claim:${ulid('01JB4274C', 1)}`;
const REQ = `req:${ulid('01JB4274Q', 1)}`;
const SESSION = 'sess-alpha';

function keep(box: Box, bytes: Buffer): string {
  const sha = sha256(bytes);
  mkdirSync(join(box.evidence, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(box.evidence, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}

function documentOf(program: string, source: JsonObject | null): JsonObject {
  return {
    format: 1, profile: 'board', seed: 4274, title: 'Provenance', description: "#932's fixture crate as a logic item.",
    size: [64, 36], transport: { span: '1s', frame_rate: [60, 1] }, controls: {},
    items: { [ITEM]: { id: ITEM, kind: 'logic@1', name: 'Rules', order: 'a1', params: { program, step_rate: 60, writes: { n: { type: 'i32' } }, ...(source ? { source } : {}) } } },
  };
}

export interface Row { result: string; raw: JsonObject }
export type DeepRunPlanted = 'provenance_passes_sourceless';
export function deepRun(box: Box, program: Buffer, source: JsonObject | null, claim: Claim, planted?: DeepRunPlanted): Row {
  const sha = keep(box, program);
  const scenario: JsonObject = {
    evidence: box.evidence,
    sessions: { [SESSION]: { thread: 'thread-alpha', name: 'Claude Code: rules', process: { pid: 4100, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 4100, ppid: 3000, start: 1_000 }],
    panels: { main: { rect: [0, 0, 800, 600] } },
    docs: { [DOC]: { panel: 'main' } },
    claims: { [CLAIM]: { session: SESSION, deliverables: [DOC], requirements: [{ id: REQ, check: { kind: KIND } }], repo: claim.repo, commit: claim.commit } },
    ...(planted ? { planted } : {}),
    calls: [
      { call: 'deep_show', session: SESSION, doc: DOC, document: documentOf(sha, source), include: ['issues'] },
      { call: 'verdict', claim: CLAIM },
    ],
  };
  const r = spawnSync(binOf('deep-show'), ['run'], { cwd: REPO, env: box.env, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 256 * MIB, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const what = `deep-show run (exit ${r.status}; stderr: ${(r.stderr ?? '').slice(-2000)})`;
  expect(r.status, `${what} exits 0; stdout: ${(r.stdout ?? '').slice(0, 1500)}`).toBe(0);
  const out = obj(JSON.parse((r.stdout ?? '').split('\n').find(Boolean) ?? 'null') as JsonValue, what);
  expect(out['ok'], `deep-show run takes the scenario: ${show(out)}`).toBe(true);
  const replies = arr(out['replies'], 'deep-show run replies').map((v, i) => obj(v, `reply ${i}`));
  expect(replies[0]!['outcome'], `the document holding the logic item is presented: ${show(replies[0])}`).toBe('presented');
  const rows = arr(replies[1]!['requirements'], `the verdict's requirements: ${show(replies[1])}`).filter(isObject);
  const raw = rows.find((row) => row['id'] === REQ);
  expect(raw, `the verdict has a row for the ${KIND} requirement: ${show(replies[1])}`).toBeDefined();
  return { result: String(raw!['result']), raw: raw! };
}

export interface Report { verdict: JsonValue; failures: JsonObject[]; refusals: JsonObject[]; ask: JsonValue; differs: JsonValue }
function reportsIn(v: JsonValue | undefined): JsonObject[] {
  if (Array.isArray(v)) return v.flatMap(reportsIn);
  if (!isObject(v)) return [];
  const here = ['verdict', 'failures', 'refusals', 'ask', 'differs'].every((k) => k in v) ? [v] : [];
  return [...here, ...Object.values(v).flatMap(reportsIn)];
}
export function reportOf(row: Row): Report {
  const found = reportsIn(row.raw);
  expect(found.length, `the ${KIND} row holds one report with its verdict, failures, refusals, ask and differs: ${show(row.raw)}`).toBe(1);
  const r = found[0]!;
  return {
    verdict: r['verdict'] ?? null, ask: r['ask'] ?? null, differs: r['differs'] ?? null,
    failures: arr(r['failures'], 'failures').map((f, i) => obj(f, `failures[${i}]`)),
    refusals: arr(r['refusals'], 'refusals').map((f, i) => obj(f, `refusals[${i}]`)),
  };
}
export function holdsText(v: JsonValue | undefined, text: string): boolean {
  if (typeof v === 'string') return v === text;
  if (Array.isArray(v)) return v.some((x) => holdsText(x, text));
  if (isObject(v)) return Object.values(v).some((x) => holdsText(x, text));
  return false;
}
