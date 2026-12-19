import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = resolve(HERE, '..', '..', '..');
const TARGET_DIR = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const CARGO_ENV: NodeJS.ProcessEnv = {
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
};
export const TIMEOUT = 3_600_000;
const RUN_TIMEOUT = TIMEOUT - 300_000;
const MIB = 1024 * 1024;

export const MAC_TARGET = 'aarch64-apple-darwin';
export const WASM_TARGET = 'wasm32-unknown-unknown';
export const WASM32_SCRIPT = join(REPO, 'scripts', 'physics-wasm32.mjs');

export const blocked = (why: string): never => {
  throw Error(`BLOCKED: ${why}`);
};

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const show = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 600) ?? 'undefined';
export const finite = (v: JsonValue | undefined): v is number => typeof v === 'number' && Number.isFinite(v);

export function onReferenceMac(): void {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') {
    blocked(`this half of the criterion runs on macOS arm64 only; this host is ${process.platform} ${process.arch}, so it is not proven here`);
  }
}

let built: { bin: string; error: string } | undefined;
export function physicsBin(): string {
  if (!built) {
    const args = ['build', '--locked', '-p', 'deep-physics-rapier', '--bin', 'deep-physics'];
    const run = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...CARGO_ENV } });
    if (run.error && (run.error as NodeJS.ErrnoException).code === 'ENOENT') blocked('cargo is not on this machine');
    let error = '';
    if (run.error) error = `cargo could not run: ${run.error.message}`;
    else if (run.status !== 0) error = `cargo ${args.join(' ')} failed: ${(run.stderr ?? '').slice(-3000)}`;
    const bin = join(mkdtempSync(join(tmpdir(), 'deep-191-6069a-')), 'deep-physics');
    if (error === '') copyFileSync(join(TARGET_DIR, 'debug', 'deep-physics'), bin);
    built = { bin, error };
  }
  if (built.error !== '') blocked(`the debug deep-physics does not build: ${built.error}`);
  return built.bin;
}

export interface Replies {
  what: string;
  problem: string;
  replies: JsonObject[];
}

function answered(what: string, command: string, args: string[], calls: JsonObject[], env: NodeJS.ProcessEnv): Replies {
  const run = spawnSync(command, args, {
    cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB,
    timeout: RUN_TIMEOUT, killSignal: 'SIGKILL', env,
  });
  const code = (run.error as NodeJS.ErrnoException | undefined)?.code;
  if (code === 'ETIMEDOUT') throw Error(`INCONCLUSIVE: ${what} did not finish within ${RUN_TIMEOUT / 60_000} minutes`);
  if (run.error && code !== 'EPIPE') blocked(`${what} could not be run: ${run.error.message}`);
  const stdout = run.stdout ?? '';
  const no = (problem: string): Replies => ({ what, problem, replies: [] });
  if (run.status !== 0) return no(`${what} exits ${String(run.status)}, not 0; stderr: ${(run.stderr ?? '').slice(-1500)}`);
  const lines = stdout.split('\n').filter((l) => l.trim() !== '');
  if (lines.length !== calls.length) return no(`${what} wrote ${lines.length} replies to ${calls.length} calls: ${stdout.slice(0, 600)}`);
  const replies: JsonObject[] = [];
  for (const [i, line] of lines.entries()) {
    let v: JsonValue;
    try {
      v = JSON.parse(line) as JsonValue;
    } catch {
      return no(`${what}: reply ${i} is not JSON: ${line.slice(0, 300)}`);
    }
    if (!isObject(v)) return no(`${what}: reply ${i} is not an object: ${line.slice(0, 300)}`);
    replies.push(v);
  }
  return { what, problem: '', replies };
}

export function onNative(calls: JsonObject[]): Replies {
  return answered('the debug deep-physics', physicsBin(), [], calls, { ...process.env });
}

export function onWasm32(calls: JsonObject[]): Replies {
  if (!existsSync(WASM32_SCRIPT)) blocked(`the wasm32 runner ${WASM32_SCRIPT} is missing`);
  return answered('deep-physics in wasm32 (node scripts/physics-wasm32.mjs)', process.execPath, [WASM32_SCRIPT], calls, { ...process.env, ...CARGO_ENV });
}

export const KIT_CALLS: JsonObject[] = [{ call: 'runtime' }, { call: 'backend' }, { call: 'behavior_fixtures' }, { call: 'behavior_kit' }];

export interface KitRun {
  runtime: JsonObject;
  backend: JsonObject;
  fixtures: JsonObject[];
  report: JsonObject;
}

export function heldFixtures(what: string, held: JsonObject | undefined): { fixtures: JsonObject[]; problem: string } {
  const list = held?.['fixtures'];
  if (held?.['ok'] !== true || !Array.isArray(list)) return { fixtures: [], problem: `${what}: behavior_fixtures answered ${show(held)}` };
  const fixtures = list.filter(isObject);
  if (fixtures.length !== list.length || fixtures.length === 0) return { fixtures: [], problem: `${what}: behavior_fixtures holds no list of fixture objects: ${show(held)}` };
  return { fixtures, problem: '' };
}

export function kitRun(r: Replies): { run?: KitRun; problem: string } {
  if (r.problem !== '') return { problem: r.problem };
  const [runtime, backend, held, report] = r.replies as [JsonObject, JsonObject, JsonObject, JsonObject];
  const { fixtures, problem } = heldFixtures(r.what, held);
  if (problem !== '') return { problem };
  return { run: { runtime, backend, fixtures, report }, problem: '' };
}
