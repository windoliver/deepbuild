import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const SUITE = HERE;
export const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const CARGO_ENV: NodeJS.ProcessEnv = {
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  PATH: existsSync(RUSTUP_BIN) ? `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` : process.env['PATH'],
};
const MIB = 1024 * 1024;

export const BUILD_TIMEOUT = 3_600_000;
export const TIMEOUT = 1_200_000;

export const FLICKS = 705_600_000;
export const STEP = FLICKS / 60;
const MS = FLICKS / 1000;
export const seconds = (s: number): number => Math.round(s * FLICKS);

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}; this is not a pass`); };
export const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);
export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const show = (v: unknown, n = 1500): string => JSON.stringify(v)?.slice(0, n) ?? 'undefined';
export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object: ${show(v, 600)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is a list: ${show(v, 600)}`).toBe(true);
  return v as JsonValue[];
}
export function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string: ${show(v, 200)}`).toBe('string');
  return v as string;
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.join('\n  ')}`).toEqual([]);
}

const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);
function cargo(args: string[]): string {
  const run = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...CARGO_ENV } });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${args.join(' ')} failed:\n${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Updating|Locking|^warning|^\s*(\||=|-->)|^\s*\d+ \|/.test(l)).join('\n').slice(-4000)}`;
  return '';
}
let binDir = '';
let built: { bin: string; error: string } | null = null;
function build(): { bin: string; error: string } {
  if (built) return built;
  binDir = mkdtempSync(join(tmpdir(), 'deep-1471-bin-'));
  const bin = join(binDir, exe('deep-show'));
  const error = cargo(['build', '--locked', '--bin', 'deep-show']);
  if (error === '') copyFileSync(join(TARGET, 'debug', exe('deep-show')), bin);
  built = { bin, error };
  return built;
}
export function prebuild(): void {
  beforeAll(() => { build(); }, BUILD_TIMEOUT);
}
export function showBin(): string {
  const out = build();
  if (/cargo could not run/.test(out.error)) blocked(`${out.error}: this machine lacks the Rust toolchain`);
  expect(out.error, 'deep-show builds on this host: cargo build --locked --bin deep-show').toBe('');
  return out.bin;
}
afterAll(() => { if (binDir) rmSync(binDir, { recursive: true, force: true }); binDir = ''; built = null; });

export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-1471-')); made.push(d); return d; };
}

export const UI = { id: 'deepbuild/ui', version: '1.0.0', dir: join(REPO, 'packs', 'ui-1.0.0') } as const;
export const UI_AT = `${UI.id}@${UI.version}`;
export const KIND = 'ui.radial@1';
export const FIXTURE = join(UI.dir, 'fixtures', 'radial.json');
export const WHEEL = 'wheel';
export const POINT = `${WHEEL}.point`;
export const CHOICE = `${WHEEL}.choice`;
export const PICKED = `${WHEEL}.brain.picked`;

export function packOnDisk(): void {
  expect(existsSync(join(UI.dir, 'pack.json')), `the first-party pack ${UI_AT} is in the checkout at packs/ui-1.0.0/pack.json (README: The pack)`).toBe(true);
  const manifest = obj(JSON.parse(readFileSync(join(UI.dir, 'pack.json'), 'utf8')) as JsonValue, 'packs/ui-1.0.0/pack.json');
  expect([manifest['name'], manifest['version']], 'packs/ui-1.0.0/pack.json names the pack ui, version 1.0.0').toEqual(['ui', '1.0.0']);
  expect(Object.keys(isObject(manifest['recipes']) ? manifest['recipes'] : {}), `packs/ui-1.0.0/pack.json lists the recipe ${KIND}`).toContain(KIND);
  expect(Object.keys(isObject(manifest['programs']) ? manifest['programs'] : {}).length, 'packs/ui-1.0.0/pack.json carries the wheel\'s program under programs').toBeGreaterThan(0);
}

export const OPTIONS_8 = ['W', 'E', 'S', 'N', 'NE', 'SE', 'SW', 'NW'] as const;
export const indexOf = (label: (typeof OPTIONS_8)[number]): number => OPTIONS_8.indexOf(label);
export const PAGE = 400;
export const CENTRE: [number, number] = [PAGE / 2, PAGE / 2];
export function bearingAt(degrees: number, distance: number): [number, number] {
  const a = (degrees * Math.PI) / 180;
  return [Math.round((CENTRE[0] + distance * Math.sin(a)) * 100) / 100, Math.round((CENTRE[1] - distance * Math.cos(a)) * 100) / 100];
}

export const DOC = (n: number): string => `01JB1471D${String(n).padStart(17, '0')}`;
export function wheelDoc(n: number, count: 4 | 8): JsonObject {
  const options = OPTIONS_8.slice(0, count).map((label) => ({ label }));
  return {
    format: 1, id: `wheel${n}`, profile: 'figure', title: `#1471 wheel ${n}`, description: `A #1471 acceptance document: one ${count}-option wheel.`,
    size: [PAGE, PAGE], seed: 1471, camera: 'cam', budget: { class: 'figure' }, transport: { span: '4s', frame_rate: [60, 1] },
    requires: { modules: { input: '^1', logic: '^1' } }, packs: [UI_AT],
    items: {
      cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [CENTRE[0], CENTRE[1], 0], view_width: PAGE } },
      [WHEEL]: { id: WHEEL, kind: KIND, name: 'Wheel', order: 'a1', params: { options }, at: { pos: [CENTRE[0], CENTRE[1], 0] } },
    },
    controls: {},
  };
}

export const SESSION = 'sess-1471';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-1471', name: 'Claude Code: radial wheel', process: { pid: 4700, start: 1_000 } } };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 4700, ppid: 1, start: 1_000 }];
export const panelOf = (k: number): string => `p${k + 1}`;

export function scenario(evidence: string, docs: string[], calls: JsonObject[], o: { fps?: number; rect?: [number, number] } = {}): JsonObject {
  const panels: JsonObject = {};
  const docMap: JsonObject = {};
  const [w, h] = o.rect ?? [PAGE, PAGE];
  docs.forEach((d, i) => { panels[panelOf(i)] = { rect: [0, 0, w, h] }; docMap[d] = { panel: panelOf(i) }; });
  return {
    evidence, sessions: SESSIONS, processes: PROCESSES, panels, docs: docMap,
    clock: { refresh_hz: o.fps ?? 120, lead: 2 * MS, check: MS / 2 }, display: [1600, 900],
    packs: [{ id: UI.id, dir: UI.dir }], calls,
  };
}

export function runShow(bin: string, sc: JsonObject, what: string): JsonObject[] {
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 2048 * MIB, timeout: TIMEOUT, killSignal: 'SIGKILL' });
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${what}: deep-show run did not finish within its timeout`);
  const stdout = r.stdout ?? '';
  expect(r.status, `${what}: deep-show run exits 0 (${r.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 800)}; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one answer line`).toBe(1);
  const out = obj(JSON.parse(lines[0]!) as JsonValue, `${what}: the answer`);
  expect(out['ok'], `${what}: deep-show run answers the scenario ok; got ${show(out)}`).toBe(true);
  const list = arr(out['replies'], `${what}: replies`).map((x, i) => obj(x, `${what}: replies[${i}]`));
  expect(list.length, `${what}: one reply per call`).toBe(arr(sc['calls'], 'calls').length);
  return list;
}

export class Script {
  readonly calls: JsonObject[] = [];
  private last = 0;
  private add(c: JsonObject, at: number): number {
    this.last = Math.max(this.last + 1, Math.round(at));
    this.calls.push({ ...c, at: this.last });
    return this.calls.length - 1;
  }
  packs(): number { return this.add({ call: 'packs' }, 1); }
  present(doc: string, document: JsonObject): number {
    return this.add({ call: 'deep_show', session: SESSION, doc, document, include: ['issues'] }, 1);
  }
  pointer(panel: string, type: 'down' | 'move' | 'up', pos: [number, number], at: number): number {
    return this.add({ call: 'input', panel, event: { type, pos, button: 'primary' } }, at);
  }
  click(panel: string, pos: [number, number], at: number): void {
    this.pointer(panel, 'down', pos, at);
    this.pointer(panel, 'up', pos, at + STEP / 2);
  }
  digit(panel: string, k: number, at: number): void {
    this.add({ call: 'input', panel, event: { type: 'key', key: String(k), code: `Digit${k}`, phase: 'down' } }, at);
    this.add({ call: 'input', panel, event: { type: 'key', key: String(k), code: `Digit${k}`, phase: 'up' } }, at + STEP / 2);
  }
  logic(doc: string, steps: number): number { return this.add({ call: 'logic', doc, steps }, this.last + STEP); }
  track(doc: string): number { return this.add({ call: 'track', doc }, this.last + STEP); }
  pixels(doc: string, t: number): number { return this.add({ call: 'eval', doc, t, pixels: true }, this.last + STEP); }
}

export function installed(reply: JsonObject, what: string): void {
  const rows = arr(reply['packs'], `${what}: packs`).filter(isObject).filter((r) => r['pack'] === UI.id && String(r['version'] ?? '') === UI.version);
  expect(rows.length, `${what}: the packs reply has one row for ${UI_AT}: ${show(reply)}`).toBe(1);
  expect(rows[0]!['state'], `${what}: ${UI_AT} installs from packs/ui-1.0.0, its programs' fixtures passing: ${show(rows[0], 2500)}`).toBe('installed');
}
export function presented(reply: JsonObject, what: string): void {
  const issues = Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : [];
  expect(reply['outcome'], `${what} is presented: ${show(reply['issues'] ?? reply, 2500)}`).toBe('presented');
  expect(issues.filter((i) => i['severity'] === 'error').map((i) => show(i, 400)), `${what} is presented with no error`).toEqual([]);
}

export interface Played { picked: JsonValue; track: JsonObject[] }
export function playedOf(reply: JsonObject, what: string): Played {
  expect(reply['code'], `${what}: the logic call answers, not refuses: ${show(reply, 1500)}`).toBeUndefined();
  const steps = arr(reply['steps'], `${what}: steps`).filter(isObject);
  expect(steps.length, `${what}: the logic run has steps`).toBeGreaterThan(0);
  const last = steps.reduce((a, b) => (Number(b['step']) > Number(a['step']) ? b : a));
  const arrays = isObject(last['arrays']) ? last['arrays'] : {};
  const value = arrays[PICKED];
  const picked = Array.isArray(value) && value.length === 1 ? value[0]! : value ?? null;
  const track = Array.isArray(reply['track']) ? reply['track'].filter(isObject) : [];
  return { picked, track };
}
export const phasesOf = (track: JsonObject[], control: string): string[] =>
  track.filter((e) => e['control'] === control).map((e) => (isObject(e['value']) ? String(e['value']['phase'] ?? '') : show(e['value'])));
