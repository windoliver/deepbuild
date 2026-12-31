import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TARGET = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const CARGO_ENV: NodeJS.ProcessEnv = {
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
};
const MOST_OUTPUT = 64 * 1024 * 1024;
const BUILD_TIMEOUT = 3_600_000;
const RUN_TIMEOUT = 60_000;
export const TIMEOUT = 600_000;

export function criterion(tag: string, text: string): string {
  const id = `#301.${createHash('sha256').update(text).digest('hex').slice(0, 8)}`;
  if (id !== tag) throw Error(`the criterion this file quotes hashes to ${id}, not ${tag}`);
  return tag;
}

function redact(text: string): string {
  const swaps: [string, string][] = [[REPO, '<checkout>'], [tmpdir(), '<tmp>'], [homedir(), '~']];
  return swaps.reduce((out, [from, to]) => out.split(from).join(to), text);
}
export const show = (v: unknown): string => redact(JSON.stringify(v)?.slice(0, 600) ?? 'undefined');

export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(typeof v === 'object' && v !== null && !Array.isArray(v), `${what} is an object, got ${show(v)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${show(v)}`).toBe(true);
  return v as JsonValue[];
}
export function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string, got ${show(v)}`).toBe('string');
  return v as string;
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.join('\n  ')}`).toEqual([]);
}
export function caught(failures: readonly string[], wanted: RegExp, what: string): void {
  expect(failures.some((f) => wanted.test(f)), `${what}: the judge fails it with a failure matching ${wanted}; its failures: ${failures.join(' | ') || 'none'}`).toBe(true);
}

let binDir = '';
let buildError = 'deep-input was not built';
export function prebuild(): void {
  beforeAll(() => {
    const run = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-input'], { cwd: REPO, encoding: 'utf8', maxBuffer: MOST_OUTPUT, env: { ...process.env, ...CARGO_ENV } });
    if (run.error) throw Error(`BLOCKED: cargo could not run: ${run.error.message}; this is not a pass`);
    buildError = run.status === 0 ? '' : redact((run.stderr ?? '').slice(-4000));
    if (run.status !== 0) return;
    binDir = mkdtempSync(join(tmpdir(), 'deep-301-cause-'));
    copyFileSync(join(TARGET, 'debug', 'deep-input'), join(binDir, 'deep-input'));
  }, BUILD_TIMEOUT);
  afterAll(() => { if (binDir) rmSync(binDir, { recursive: true, force: true }); });
}

export function playInput(line: JsonObject, what: string): JsonObject {
  expect(binDir, `cargo build --locked --bin deep-input succeeds: ${buildError}`).not.toBe('');
  const run = spawnSync(join(binDir, 'deep-input'), ['input'], { cwd: REPO, input: `${JSON.stringify(line)}\n`, encoding: 'utf8', maxBuffer: MOST_OUTPUT, timeout: RUN_TIMEOUT, killSignal: 'SIGKILL' });
  expect(run.status, `${what}: deep-input input exits 0; stderr: ${redact((run.stderr ?? '').slice(-1500))}`).toBe(0);
  return obj(JSON.parse(run.stdout) as JsonValue, `${what}: the answer`);
}
