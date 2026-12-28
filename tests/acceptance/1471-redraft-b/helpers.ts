import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const MIB = 1024 * 1024;

export const BUILD_TIMEOUT = 3_600_000;
export const TIMEOUT = 1_800_000;
export const FLICKS = 705_600_000;
export const STEP = FLICKS / 60;
const MS = FLICKS / 1000;

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const show = (v: unknown, n = 1500): string => JSON.stringify(v)?.slice(0, n) ?? 'undefined';

const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);
let binDir = '';
let buildError = 'deep-show was not built';
export function prebuildShow(): void {
  beforeAll(() => {
    const run = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-show'], {
      cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB,
      env: {
        ...process.env,
        CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
        CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
        PATH: existsSync(RUSTUP_BIN) ? `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` : process.env['PATH'],
      },
    });
    if (run.error) { buildError = `BLOCKED: cargo could not run: ${run.error.message}; this is not a pass`; return; }
    if (run.status !== 0) { buildError = `cargo build --locked --bin deep-show failed:\n${run.stderr.slice(-4000)}`; return; }
    binDir = mkdtempSync(join(tmpdir(), 'deep-1471b-bin-'));
    copyFileSync(join(TARGET, 'debug', exe('deep-show')), join(binDir, exe('deep-show')));
    buildError = '';
  }, BUILD_TIMEOUT);
  afterAll(() => { if (binDir) rmSync(binDir, { recursive: true, force: true }); binDir = ''; });
}
export function showBin(): string {
  if (buildError.startsWith('BLOCKED')) throw Error(buildError);
  expect(buildError, 'deep-show builds on this host').toBe('');
  return join(binDir, exe('deep-show'));
}

export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-1471b-')); made.push(d); return d; };
}

export const SESSION = 'sess-1471b';
export const PANEL = 'p1';
export const VIEW: [number, number] = [480, 240];
export const PACK_ID = 'deepbuild/ui';
export const PACK_AT = `${PACK_ID}@1.0.0`;
const PACK_DIR = 'packs/ui-1.0.0';

export function scenarioAt(refreshHz: number, evidence: string, doc: string, calls: JsonObject[]): JsonObject {
  return {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-1471b', name: 'Test agent: the wheel', process: { pid: 4300, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4300, ppid: 1, start: 1_000 }],
    panels: { [PANEL]: { rect: [0, 0, VIEW[0], VIEW[1]] } },
    docs: { [doc]: { panel: PANEL } },
    clock: { refresh_hz: refreshHz, lead: 2 * MS, check: MS / 2 },
    display: [1600, 900],
    packs: [{ id: PACK_ID, dir: PACK_DIR }],
    calls,
  };
}

export function runShow(sc: JsonObject, what: string): JsonObject[] {
  const bin = showBin();
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 512 * MIB, timeout: TIMEOUT, killSignal: 'SIGKILL' });
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${what}: deep-show run did not finish within its timeout`);
  const stdout = r.stdout ?? '';
  expect(r.status, `${what}: deep-show run exits 0 (${r.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 800)}; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one answer line`).toBe(1);
  const out = JSON.parse(lines[0]!) as JsonValue;
  expect(isObject(out) && out['ok'], `${what}: deep-show run takes the scenario with the pack ${PACK_AT} from ${PACK_DIR} (ok: true); it answered ${show(out)}`).toBe(true);
  const replies = (out as JsonObject)['replies'];
  expect(Array.isArray(replies) && replies.every(isObject) && replies.length, `${what}: one reply per call: ${show(replies, 600)}`).toBe((sc['calls'] as JsonValue[]).length);
  return replies as JsonObject[];
}

export class Session {
  readonly calls: JsonObject[] = [];
  private last = 0;
  private add(c: JsonObject, at: number): number {
    this.last = Math.max(this.last + 1, Math.round(at));
    this.calls.push({ ...c, at: this.last });
    return this.calls.length - 1;
  }
  present(doc: string, document: JsonObject): number {
    return this.add({ call: 'deep_show', session: SESSION, doc, document, include: ['issues'] }, 1);
  }
  private pointer(type: 'down' | 'move' | 'up', pos: [number, number], atStep: number): number {
    return this.add({ call: 'input', panel: PANEL, event: { type, pos, ...(type === 'move' ? {} : { button: 'primary' }) } }, atStep * STEP);
  }
  click(pos: [number, number], atStep: number): void {
    this.pointer('down', pos, atStep);
    this.pointer('up', pos, atStep + 0.5);
  }
  holdAndFlick(from: [number, number], through: [number, number][], to: [number, number], atStep: number, stepsApart: number): void {
    this.pointer('down', from, atStep);
    through.forEach((p, i) => this.pointer('move', p, atStep + (i + 1) * stepsApart));
    this.pointer('up', to, atStep + (through.length + 1) * stepsApart);
  }
  digit(n: number, atStep: number): void {
    for (const [phase, t] of [['down', atStep], ['up', atStep + 0.5]] as const) {
      this.add({ call: 'input', panel: PANEL, event: { type: 'key', code: `Digit${n}`, key: String(n), phase } }, t * STEP);
    }
  }
  track(doc: string, atStep: number): number { return this.add({ call: 'track', doc }, atStep * STEP); }
}

export function presented(reply: JsonObject, what: string): void {
  const errors = (Array.isArray(reply['issues']) ? reply['issues'] : []).filter((i) => isObject(i) && i['severity'] === 'error');
  expect(reply['outcome'], `${what} is presented: ${show(reply['issues'] ?? reply, 2500)}`).toBe('presented');
  expect(errors.map((i) => show(i, 400)), `${what} is presented with no error`).toEqual([]);
}

export interface Held { hash: string; entries: JsonObject[] }
export function heldTrack(reply: JsonObject, what: string): Held {
  expect(reply['code'], `${what}: the track call answers: ${show(reply, 600)}`).toBeUndefined();
  expect(typeof reply['hash'], `${what}: the track call gives the input track's hash: ${show(reply, 600)}`).toBe('string');
  expect(Array.isArray(reply['track']) && reply['track'].every(isObject), `${what}: the track call gives the track's entries: ${show(reply, 600)}`).toBe(true);
  return { hash: reply['hash'] as string, entries: reply['track'] as JsonObject[] };
}
export const entriesOn = (held: Held, control: string): JsonObject[] => held.entries.filter((e) => e['control'] === control);
