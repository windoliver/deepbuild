import { execFile, execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll } from 'vitest';
import { openAsks } from '../../../packages/asks/src/index.ts';
import { commandCheckKind } from '../../../packages/checks-command/src/index.ts';
import type { CheckResult, CheckRunnerFill, CheckSpec } from '../../../packages/conformance/src/index.ts';
import { leaseKinds, portKind } from '../../../packages/env-local/src/index.ts';
import { openCheckouts, type Checkouts, type ClaimRun } from '../../../packages/gate/src/index.ts';
import { openLeases } from '../../../packages/leases/src/index.ts';
import { openRecord } from '../../../packages/record/src/index.ts';
import { openSupervisor } from '../../../packages/supervisor/src/index.ts';
import type { Waiver } from '../../../packages/verdicts/src/index.ts';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const STAND_INS = fileURLToPath(new URL('./stand-ins/', import.meta.url));
const REAL_HOME = userInfo().homedir;

for (const key of Object.keys(process.env)) if (key.startsWith('CLAUDE') || key.startsWith('DEEP_') || key.startsWith('GIT_') || key === 'AI_AGENT') delete process.env[key];
const made: string[] = [];
export const tempDir = (): string => {
  const dir = realpathSync(mkdtempSync('/tmp/dh1522-'));
  made.push(dir);
  return dir;
};
const HOME = tempDir();
process.env.HOME = HOME;
// deadline: removing the temp folders after a file, a cargo target folder among them, on a loaded machine
const CLEANUP_MS = 300_000;
afterAll(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, CLEANUP_MS);

export const DAY = 86_400_000;
// deadline: the supervisor's ask unblock deadline, as suite 31 sets it
const UNBLOCK_MS = 2 * DAY;
// deadline: one check run's own deadline, handed to its kind: a tsc, a lint or a cargo clippy run of a tiny fixture on a machine at load 50 to 250
export const CHECK_DEADLINE_MS = 600_000;
// deadline: bounds one test's git work and claims, so a gate that hangs fails the test instead of holding the file open
export const TEST_MS = 1_800_000;

export function git(cwd: string, args: readonly string[]): string {
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      PATH: process.env.PATH ?? '/usr/bin:/bin', HOME, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0',
      GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test',
    },
  }).trim();
}
export function write(dir: string, files: Record<string, string>): void {
  for (const [path, bytes] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), bytes);
  }
}
export function makeRepo(files: Record<string, string>): string {
  const dir = join(tempDir(), 'repo');
  mkdirSync(dir, { recursive: true });
  git(dir, ['init', '-q', '-b', 'main']);
  write(dir, { '.gitignore': 'node_modules/\n.venv/\ntarget/\n', ...files });
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-q', '-m', 'base']);
  return dir;
}
export const lineOf = (text: string, needle: string): number => {
  const at = text.split('\n').findIndex((l) => l.includes(needle));
  if (at < 0) throw Error(`the fixture has no line holding ${needle}`);
  return at + 1;
};
export const without = (text: string, needle: string): string => text.split('\n').filter((l) => !l.includes(needle)).join('\n');

function clone(from: string, to: string): void {
  mkdirSync(dirname(to), { recursive: true });
  try {
    execFileSync('/bin/cp', ['-cRH', from, to], { stdio: 'pipe' });
  } catch {
    rmSync(to, { recursive: true, force: true });
    execFileSync('/bin/cp', ['-RH', from, to], { stdio: 'pipe' });
  }
}
export function installTsc(repo: string): void {
  const from = join(REPO, 'node_modules', 'typescript');
  if (!existsSync(join(from, 'bin', 'tsc'))) throw Error("BLOCKED: the repo's node_modules has no typescript (run npm ci once)");
  clone(from, join(repo, 'node_modules', 'typescript'));
  mkdirSync(join(repo, 'node_modules', '.bin'), { recursive: true });
  symlinkSync('../typescript/bin/tsc', join(repo, 'node_modules', '.bin', 'tsc'));
}
function standIn(name: string, at: string): void {
  mkdirSync(dirname(at), { recursive: true });
  copyFileSync(join(STAND_INS, `${name}.cjs`), at);
  chmodSync(at, 0o755);
}
export const installEslint = (repo: string): void => standIn('eslint', join(repo, 'node_modules', '.bin', 'eslint'));
export const installRuff = (repo: string): void => standIn('ruff', join(repo, '.venv', 'bin', 'ruff'));

const spec = (runner: string, inputs: string[]): CheckSpec => ({ kind: 'command', runner, inputs, depth: 'unit', oracle: 'code', contract: null });
const check = (name: string, runner: string, inputs: string[]) => ({ check: name, spec: spec(runner, inputs), deadline: CHECK_DEADLINE_MS, on_base: 'passes' as const, own: [] as string[] });
export const TSC = 'node_modules/.bin/tsc -p tsconfig.json';
export const ESLINT = 'node_modules/.bin/eslint src';
export const RUFF = '.venv/bin/ruff check app';
export const CLIPPY = 'cargo clippy --offline -- -D warnings';
export const TYPECHECK = check('typecheck', TSC, ['src/**', 'tsconfig.json']);
export const LINT = check('lint', ESLINT, ['src/**']);
export const PYLINT = check('lint', RUFF, ['app/**']);
export const CLIPPY_CHECK = check('clippy', CLIPPY, ['src/**', 'Cargo.toml']);

function toolchainBin(): string | null {
  const root = join(REAL_HOME, '.rustup', 'toolchains');
  const arch = process.arch === 'arm64' ? 'aarch64' : process.arch === 'x64' ? 'x86_64' : process.arch;
  const names = existsSync(root) ? readdirSync(root).filter((n) => n.includes(arch) && existsSync(join(root, n, 'bin', 'cargo-clippy'))) : [];
  const name = names.find((n) => n.startsWith('stable')) ?? names.sort().pop();
  return name ? join(root, name, 'bin') : null;
}
let cargoHome: string | undefined;
function clippy(runner: string, checkout: string, deadline: number): Promise<CheckResult> {
  const bin = toolchainBin();
  const result = (outcome: CheckResult['outcome'], message?: string, stack?: string): CheckResult => ({
    outcome, testsRun: outcome === 'passed' ? 1 : 0, evidence: [], read: [], mask: null,
    failures: message === undefined ? [] : [{ test: '(run)', file: 'src/lib.rs', line: 1, stack: stack ?? null, assertion: false, message }],
  });
  if (!bin) return Promise.resolve(result('missing', "cargo clippy isn't installed for this machine's architecture under ~/.rustup/toolchains"));
  cargoHome ??= tempDir();
  const env = { PATH: `${bin}:/usr/bin:/bin`, HOME, CARGO_HOME: join(cargoHome, 'home'), CARGO_TARGET_DIR: join(cargoHome, 'target'), CARGO_TERM_COLOR: 'never', LANG: 'en_US.UTF-8' };
  return new Promise((resolve) => {
    execFile(join(bin, 'cargo'), runner.split(/\s+/).slice(1), { cwd: checkout, env, encoding: 'utf8', timeout: deadline, killSignal: 'SIGKILL', maxBuffer: 1 << 26 }, (error, _stdout, stderr) => {
      if (!error) resolve(result('passed'));
      else if (error.killed) resolve(result('overran', 'cargo clippy was still running at the deadline'));
      else resolve(result('failed', stderr.trim() || `the command exited ${String(error.code)}`, stderr.trim()));
    });
  });
}

function textsIn(root: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (['node_modules', '.venv', '.git', 'target'].includes(entry.name) || entry.isSymbolicLink()) continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (statSync(path).size < 65_536) out[relative(root, path).split(sep).join('/')] = readFileSync(path, 'utf8');
    }
  };
  walk(root);
  return out;
}

export interface Call { runner: string; outcome: string; texts: Record<string, string> }
type Input = Parameters<Checkouts['runClaim']>[0];
export interface World {
  calls: Call[];
  claim(input: Input & { waivers?: Waiver[] }): Promise<{ run: ClaimRun; calls: Call[] }>;
  asks(): Promise<{ raised: number; delivered: number; events: string[] }>;
  close(): Promise<void>;
}
export async function openWorld(): Promise<World> {
  const dir = tempDir();
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  let delivered = 0;
  let raised = 0;
  const asks = await openAsks({ record, now: Date.now, deliver: () => { delivered++; return undefined; } });
  const raise = asks.raise.bind(asks);
  asks.raise = (...args) => { raised++; return raise(...args); };
  const leases = await openLeases({ record, now: Date.now });
  const port = portKind();
  for (const kind of leaseKinds) await leases.declare('env-local', kind, kind.name === port.kind ? port.free : undefined);
  const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: UNBLOCK_MS } } }, resources: [port], leases });
  const shipped = commandCheckKind(sup);
  const calls: Call[] = [];
  const command: CheckRunnerFill = {
    slot: 'check.kind@1', revision: 1, kind: 'command',
    run: async (s, ctx) => {
      const texts = textsIn(ctx.checkout);
      const r = s.runner.startsWith('cargo ') ? await clippy(s.runner, ctx.checkout, ctx.deadline) : await shipped.run(s, ctx);
      calls.push({ runner: s.runner, outcome: r.outcome, texts });
      return r;
    },
  };
  const service = await openCheckouts({ store: join(dir, 'store'), root: join(dir, 'checkouts'), kinds: [command], host: sup, leases, now: Date.now });
  return {
    calls,
    claim: async (input) => {
      const before = calls.length;
      const run = await service.runClaim(input);
      return { run, calls: calls.slice(before) };
    },
    asks: async () => ({ raised, delivered, events: (await record.read({ after: 0, limit: 1000 })).map((e) => e.kind).filter((kind) => kind.startsWith('ask.')) }),
    close: async () => {
      await service.close();
      await sup.close();
      await record.close();
    },
  };
}

export interface Listed { file: string; line: number; directive: string; hid: string[] }
export function listed(run: ClaimRun): Listed[] {
  const given = (run as unknown as { directives?: unknown }).directives;
  if (!Array.isArray(given)) return [];
  return given.map((entry: unknown) => {
    const e = (entry ?? {}) as Record<string, unknown>;
    return { file: String(e.file), line: Number(e.line), directive: String(e.directive), hid: [e.hid].flat().filter((h): h is string => typeof h === 'string' && h.length > 0) };
  });
}
export const said = (run: ClaimRun): string => run.reasons.join('\n');
export const numbered = (n: number): RegExp => new RegExp(`(?<!\\d)${n}(?!\\d)`);
