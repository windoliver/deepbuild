import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const MIB = 1024 * 1024;
const EXE = process.platform === 'win32' ? 'deep-show.exe' : 'deep-show';

export const BUILD_TIMEOUT = 3_600_000;
export const TIMEOUT = 1_800_000;
export const FLICKS = 705_600_000;
const MS = FLICKS / 1000;

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const show = (v: unknown, n = 1500): string => JSON.stringify(v)?.slice(0, n) ?? 'undefined';

let binDir = '';
let buildError = '';
function buildDeepShow(): void {
  const env = {
    ...process.env,
    CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
    CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    PATH: existsSync(RUSTUP_BIN) ? `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` : process.env['PATH'],
  };
  const run = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-show'], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, env });
  if (run.error) { buildError = `BLOCKED: cargo could not run (${run.error.message}); this is not a pass`; return; }
  if (run.status !== 0) { buildError = `cargo build --locked --bin deep-show failed:\n${(run.stderr ?? '').slice(-4000)}`; return; }
  binDir = mkdtempSync(join(tmpdir(), 'deep-1471a-bin-'));
  copyFileSync(join(TARGET, 'debug', EXE), join(binDir, EXE));
}
export function prebuildDeepShow(): void {
  beforeAll(buildDeepShow, BUILD_TIMEOUT);
  afterAll(() => { if (binDir) rmSync(binDir, { recursive: true, force: true }); binDir = ''; });
}
function deepShow(): string {
  expect(buildError, 'deep-show builds on this host').toBe('');
  return join(binDir, EXE);
}

export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-1471a-')); made.push(d); return d; };
}

export const SESSION = 'sess-1471a';
export const PANEL = 'p1';
export const PACK = { id: 'deepbuild/ui', dir: 'packs/ui-1.0.0' };
export const PACK_AT = 'deepbuild/ui@1.0.0';

export function scenarioAt(refreshHz: number, evidence: string, doc: string, size: [number, number], calls: JsonObject[]): JsonObject {
  return {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-1471a', name: 'Claude Code: the wheel', process: { pid: 4300, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4300, ppid: 1, start: 1_000 }],
    panels: { [PANEL]: { rect: [0, 0, size[0], size[1]] } },
    docs: { [doc]: { panel: PANEL } },
    clock: { refresh_hz: refreshHz, lead: 2 * MS, check: MS / 2 },
    display: [1600, 900],
    packs: [PACK],
    calls,
  };
}

export function runShow(sc: JsonObject, what: string): JsonObject[] {
  const r = spawnSync(deepShow(), ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 512 * MIB, timeout: TIMEOUT, killSignal: 'SIGKILL' });
  const stdout = r.stdout ?? '';
  expect(r.status, `${what}: deep-show run exits 0 (${r.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 800)}; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one answer line`).toBe(1);
  const out = JSON.parse(lines[0]!) as JsonValue;
  expect(isObject(out) && out['ok'], `${what}: deep-show run answers the scenario ok, with the pack ${PACK.id} installed from ${PACK.dir}; got ${show(out)}`).toBe(true);
  const replies = (out as JsonObject)['replies'];
  expect(Array.isArray(replies) && replies.length === (sc['calls'] as JsonValue[]).length && replies.every(isObject), `${what}: one reply per call: ${show(replies, 600)}`).toBe(true);
  return replies as JsonObject[];
}

export function expectPresented(reply: JsonObject, what: string): void {
  const issues = Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : [];
  expect(reply['outcome'], `${what} is presented: ${show(reply['issues'] ?? reply, 2500)}`).toBe('presented');
  expect(issues.filter((i) => i['severity'] === 'error').map((i) => show(i, 400)), `${what} is presented with no error`).toEqual([]);
}

export interface HeldTrack { hash: string; entries: JsonObject[] }
export function heldTrack(reply: JsonObject, what: string): HeldTrack {
  expect(typeof reply['hash'] === 'string' && reply['hash'] !== '' && Array.isArray(reply['track']), `${what}: the track call answers its entries and their hash: ${show(reply, 800)}`).toBe(true);
  return { hash: reply['hash'] as string, entries: (reply['track'] as JsonValue[]).filter(isObject) };
}
