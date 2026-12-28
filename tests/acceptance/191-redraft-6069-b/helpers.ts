import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll } from 'vitest';
import { isObject, type JsonObject, type JsonValue } from './judge.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const TARGET_DIR = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
export const CARGO_ENV: NodeJS.ProcessEnv = {
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
};
export const TIMEOUT = 3_600_000;
const RUN_LIMIT = TIMEOUT - 300_000;
const MIB = 1024 * 1024;
export const MAC_ARM64 = 'aarch64-apple-darwin';
export const WASM32 = 'wasm32-unknown-unknown';
const WASM32_SCRIPT = join(REPO, 'scripts', 'physics-wasm32.mjs');
const PHYSICS_BIN = 'deep-physics';


export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };

export function macArm64OrBlocked(): void {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') {
    blocked(`this criterion's macOS arm64 run needs a macOS arm64 host; this one is ${process.platform} ${process.arch}`);
  }
}

let binDir = '';
let built: { bin: string; error: string } | undefined;
afterAll(() => { if (binDir) rmSync(binDir, { recursive: true, force: true }); binDir = ''; built = undefined; });

function nativeBin(): { bin: string; error: string } {
  if (built) return built;
  binDir = mkdtempSync(join(tmpdir(), 'deep-191-6069b-'));
  const bin = join(binDir, PHYSICS_BIN);
  const args = ['build', '--locked', '--bin', PHYSICS_BIN];
  const run = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * MIB, env: { ...process.env, ...CARGO_ENV } });
  const code = (run.error as NodeJS.ErrnoException | undefined)?.code;
  if (code === 'ENOENT') blocked(`cargo isn't on this machine (looked on PATH and in ${RUSTUP_BIN})`);
  let error = '';
  if (run.error) error = `cargo ${args.join(' ')} could not run: ${run.error.message}`;
  else if (run.status !== 0) error = `cargo ${args.join(' ')} failed:\n${(run.stderr ?? '').split('\n').filter((l) => !/Compiling|Finished|Blocking waiting|Downloaded|Downloading|Updating|Locking/.test(l)).join('\n').slice(-4000)}`;
  if (error === '') copyFileSync(join(TARGET_DIR, 'debug', PHYSICS_BIN), bin);
  built = { bin, error };
  return built;
}

export interface Asked { what: string; problem: string; replies: JsonObject[] }

function runOn(command: string, args: string[], calls: JsonObject[], what: string, env?: NodeJS.ProcessEnv): Asked {
  const run = spawnSync(command, args, {
    cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 4096 * MIB,
    timeout: RUN_LIMIT, killSignal: 'SIGKILL', ...(env ? { env } : {}),
  });
  const code = (run.error as NodeJS.ErrnoException | undefined)?.code;
  if (code === 'ETIMEDOUT') throw Error(`INCONCLUSIVE: ${what} didn't answer within ${RUN_LIMIT / 60_000} minutes`);
  if (run.error && code !== 'EPIPE') blocked(`${what} couldn't be run: ${run.error.message}`);
  const stdout = run.stdout ?? '';
  const no = (problem: string): Asked => ({ what, problem, replies: [] });
  if (run.status !== 0) return no(`${what} exits ${String(run.status)}, not 0; stdout: ${stdout.trim().slice(0, 600)}; stderr: ${(run.stderr ?? '').trim().slice(-1500)}`);
  const lines = stdout.split('\n').filter((l) => l.trim() !== '');
  if (lines.length !== calls.length) return no(`${what} wrote ${lines.length} replies to ${calls.length} calls: ${stdout.slice(0, 600)}`);
  const replies: JsonObject[] = [];
  for (const [i, line] of lines.entries()) {
    let v: JsonValue;
    try { v = JSON.parse(line) as JsonValue; } catch { return no(`${what}: reply ${i} isn't JSON: ${line.slice(0, 300)}`); }
    if (!isObject(v)) return no(`${what}: reply ${i} isn't an object: ${line.slice(0, 300)}`);
    replies.push(v);
  }
  return { what, problem: '', replies };
}

export function askNative(calls: JsonObject[]): Asked {
  const b = nativeBin();
  if (b.error) return { what: `cargo build --locked --bin ${PHYSICS_BIN}`, problem: b.error, replies: [] };
  return runOn(b.bin, [], calls, `${PHYSICS_BIN} (debug, ${process.platform} ${process.arch})`);
}

export function askWasm32(calls: JsonObject[]): Asked {
  return runOn(process.execPath, [WASM32_SCRIPT], calls, 'deep-physics in wasm32 (node scripts/physics-wasm32.mjs)', { ...process.env, ...CARGO_ENV });
}

export const CALLS: JsonObject[] = [{ call: 'runtime' }, { call: 'backend' }, { call: 'behavior_fixtures' }, { call: 'behavior_kit' }];

