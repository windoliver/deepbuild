import { spawnSync } from 'node:child_process';
import { accessSync, constants, copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const TIMEOUT = 1_800_000;
const BUILD_TIMEOUT = 3_600_000;
const MIB = 1024 * 1024;
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const RUSTUP = '/opt/homebrew/opt/rustup/bin';

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}; this is not a pass`); };
export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const show = (v: unknown, n = 2500): string => JSON.stringify(v)?.slice(0, n) ?? 'undefined';

const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);
const executable = (path: string): boolean => { try { accessSync(path, constants.X_OK); return true; } catch { return false; } };
const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));
function cargoBuild(name: string): string {
  const env: NodeJS.ProcessEnv = {
    ...process.env, PATH: `${RUSTUP}${delimiter}${process.env['PATH'] ?? ''}`,
    CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  };
  const r = spawnSync('cargo', ['build', '--locked', '--bin', name], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 64 * MIB });
  if (r.error) return `cargo could not run: ${r.error.message}`;
  if (r.status === 0) return '';
  const lines = (r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Locking|Updating/.test(l));
  return `cargo build --locked --bin ${name} failed:\n${lines.join('\n').slice(-3000)}`;
}

export function useShow(): () => string {
  let dir = '';
  let made = { path: '', error: 'deep-show was not built before the test' };
  beforeAll(() => {
    const supplied = process.env['DEEP_BIN_DIR'];
    if (supplied !== undefined) {
      const path = join(resolve(supplied), exe('deep-show'));
      made = { path, error: executable(path) ? '' : 'DEEP_BIN_DIR holds no deep-show to run' };
      return;
    }
    dir = mkdtempSync(join(tmpdir(), 'deep-2300-ac5b-bin-'));
    const error = cargoBuild('deep-show');
    const path = join(dir, exe('deep-show'));
    if (error === '') copyFileSync(join(targetDir(), 'debug', exe('deep-show')), path);
    made = { path, error };
  }, BUILD_TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    if (/cargo could not run/.test(made.error)) blocked(`${made.error}: this machine lacks the Rust toolchain`);
    expect(made.error, 'deep-show builds on this host').toBe('');
    return made.path;
  };
}

const SESSION = 'sess-2300-ac5b';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-2300-ac5b', name: 'Claude Code: pad grid', process: { pid: 4300, start: 1_000 } } };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 4300, ppid: 1, start: 1_000 }];
const FLICKS = 705_600_000;
const MS = FLICKS / 1000;
const CLOCK: JsonObject = { refresh_hz: 120, lead: 2 * MS, check: MS / 2 };
const DISPLAY: [number, number] = [1600, 900];
export const DOC = (n: number): string => `01JB2300B${String(n).padStart(17, '0')}`;

export function showAll(bin: string, docs: Array<{ doc: string; document: JsonObject }>, what: string): JsonObject[] {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-2300-ac5b-'));
  try {
    const panels: JsonObject = {};
    const docMap: JsonObject = {};
    docs.forEach((d, i) => { panels[`p${i + 1}`] = { rect: [0, 0, 960, 540] }; docMap[d.doc] = { panel: `p${i + 1}` }; });
    const calls: JsonObject[] = docs.map((d) => ({ call: 'deep_show', session: SESSION, doc: d.doc, document: d.document, include: ['issues'], at: 0 }));
    const sc: JsonObject = { evidence, sessions: SESSIONS, processes: PROCESSES, panels, docs: docMap, clock: CLOCK, display: DISPLAY, calls };
    const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 512 * MIB, timeout: TIMEOUT, killSignal: 'SIGKILL' });
    const stdout = r.stdout ?? '';
    expect(r.status, `${what}: deep-show run exits 0 (${r.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 800)}; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
    const lines = stdout.split('\n').filter((l) => l !== '');
    expect(lines.length, `${what}: one answer line`).toBe(1);
    const out = JSON.parse(lines[0]!) as JsonValue;
    expect(isObject(out) && out['ok'], `${what}: deep-show run answers the scenario ok: ${show(out)}`).toBe(true);
    const replies = (isObject(out) && Array.isArray(out['replies']) ? out['replies'] : []).filter(isObject);
    expect(replies.length, `${what}: one reply per document`).toBe(docs.length);
    return replies;
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

export const errorsOf = (reply: JsonObject): JsonObject[] =>
  (Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : []).filter((i) => i['severity'] === 'error');

export function presented(reply: JsonObject, what: string): void {
  expect(reply['outcome'], `${what} is presented: ${show(reply['issues'] ?? reply)}`).toBe('presented');
  expect(errorsOf(reply), `${what} is presented with no error`).toEqual([]);
}

export const PAGE: [number, number] = [960, 540];
export const CONTROL = 'initials';

export function padDoc(id: string, rows: string[] | null): JsonObject {
  const control: JsonObject = { kind: 'text', class: 'document', label: 'Initials', role: 'textbox', text: { max_bytes: 64, lines: 'one' } };
  if (rows !== null) control['pad'] = { rows };
  return {
    format: 1, id, profile: 'figure', title: `#2300 ${id}`, description: `The #2300 acceptance tests' document ${id}.`, size: PAGE, seed: 2300, camera: 'cam',
    transport: { span: '4s', frame_rate: [60, 1] }, requires: { modules: { input: '^1' } },
    items: {
      cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [PAGE[0] / 2, PAGE[1] / 2, 0], view_width: PAGE[0] } },
      board: { id: 'board', kind: 'rect@1', name: 'Board', role: 'part', order: 'a1', params: { box: [40, 40, 400, 120], paint: { fill: { role: 'muted' } } } },
    },
    controls: { [CONTROL]: control },
  };
}
