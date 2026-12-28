import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

export const AC1 = 'AC1 #3931.530b8f9d';

function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function obj(value: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(value), `${what} is an object, got ${JSON.stringify(value)?.slice(0, 600)}`).toBe(true);
  return value as JsonObject;
}
function arr(value: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(value), `${what} is an array, got ${JSON.stringify(value)?.slice(0, 600)}`).toBe(true);
  return value as JsonValue[];
}
function num(value: JsonValue | undefined, what: string): number {
  expect(typeof value === 'number' && Number.isFinite(value), `${what} is a finite number, got ${JSON.stringify(value)?.slice(0, 200)}`).toBe(true);
  return value as number;
}
function str(value: JsonValue | undefined, what: string): string {
  expect(typeof value, `${what} is a string, got ${JSON.stringify(value)?.slice(0, 600)}`).toBe('string');
  return value as string;
}
const shown = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 1500) ?? 'undefined';

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 40).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], name: string, what: string): void {
  expect(failures.length, `${what} fails this check, but the check found nothing wrong`).toBeGreaterThan(0);
  expect(failures.some((f) => f.includes(name)), `${what}: a failure names "${name}"; the failures were:\n  ${failures.slice(0, 40).join('\n  ')}`).toBe(true);
}

const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);
const targetDir = (): string => process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target');
const CARGO_ARGS = ['build', '--locked', '--bin', 'deep-gpu', '--features', 'test-meter'];
function cargoBuild(): string {
  const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
  const run = spawnSync('cargo', CARGO_ARGS, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${CARGO_ARGS.join(' ')} failed:\n${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(0, 4000)}`;
  return '';
}

export function useTestMeterBuild(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-3931-bin-'));
    error = cargoBuild();
    if (error === '') copyFileSync(join(targetDir(), 'debug', exe('deep-gpu')), join(dir, exe('deep-gpu')));
  }, 3_600_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(error, `the binary builds: cargo ${CARGO_ARGS.join(' ')}`).toBe('');
    return join(dir, exe('deep-gpu'));
  };
}

export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-3931-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

const LOOK: JsonObject = {
  id: 'look-3931', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'The #3931 acceptance look.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3', sand: '#e6d3a3' },
  roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone', sand: 'sand' },
  themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'filmic', exposure: 0, finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
  status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
  status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
  min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
};

function stillShowpiece(): JsonObject {
  const items: JsonObject = {
    cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'perspective', target: [0, 0, 0], orbit: { azimuth: 30, elevation: 30, distance: 12 }, fov: 40 } },
    stone: { id: 'stone', kind: 'material@1', name: 'Stone', order: 'a1', params: { base_color: [0.6, 0.6, 0.6, 1], roughness: 0.8 } },
    ground: { id: 'ground', kind: 'mark.box@1', name: 'Ground', order: 'a2', params: { size: [20, 0.2, 20] }, at: { pos: [0, -0.1, 0] }, material: 'stone' },
    sun: { id: 'sun', kind: 'light.sun@1', name: 'Sun', order: 'a3', params: { illuminance: 3, shadow: true }, at: { rot: [-55, 30, 0] } },
  };
  for (let i = 0; i < 6; i++) {
    items[`box-${i}`] = { id: `box-${i}`, kind: 'mark.box@1', name: `Box ${i}`, order: `b${i}`, params: { size: [1, 1 + (i % 3), 1] }, at: { pos: [(i % 3) * 2.5 - 2.5, (1 + (i % 3)) / 2, Math.floor(i / 3) * 2.5 - 1.25] }, material: 'stone' };
  }
  return {
    format: 1, profile: 'scene', title: 'A #3931 still showpiece', description: 'A #3931 acceptance fixture.', size: [480, 320], camera: 'cam',
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' }, transport: { span: '60s' }, items,
    channels: { slide: { target: 'items/box-0/at/pos/0', type: 'f32', keys: { k0: { t: '0s', value: -2.5, interp: 'linear' }, k1: { t: '60s', value: 2.5, interp: 'linear' } } } },
  };
}

export interface Charge { from: number; to?: number; gpu_ms: number }
export interface BatteryReading { frame: number; percent: number; state: 'discharging' | 'charging' }
export interface CameraMove { frame: number; camera: { session: string; azimuth: number } }
export interface LiveSpec { frames: number; charges: Charge[]; battery: BatteryReading[]; events?: CameraMove[]; planted?: 'reclimbs_without_view_change' }
export interface Change { frame: number; from: string; to: string; reason: string; effective: number }
export interface Live { rungs: Map<number, string>; changes: Change[] }

const WRITER = 'agent:alpha';

function liveOf(reply: JsonObject, what: string): Live {
  expect(reply['code'], `${what} was answered, not refused: ${shown(reply)}`).toBeUndefined();
  const rungs = new Map<number, string>();
  arr(reply['frames'], `${what}: frames`).forEach((f, i) => {
    const o = obj(f, `${what}: frames[${i}]`);
    const at = `${what}: frame ${String(o['frame'])}`;
    const view = obj(arr(o['views'], `${at}: views`).map((x) => obj(x, `${at}: a view`)).find((x) => x['session'] === 's'), `${at}: the view of s`);
    rungs.set(num(o['frame'], `${at}.frame`), str(view['rung'], `${at}: rung`));
  });
  const changes = arr(reply['changes'], `${what}: changes`)
    .map((c, i) => obj(c, `${what}: changes[${i}]`))
    .filter((o) => o['from'] !== null)
    .map((o, i): Change => {
      const at = `${what}: change ${i}`;
      return { frame: num(o['frame'], `${at}.frame`), from: str(o['from'], `${at}.from`), to: str(o['to'], `${at}.to`), reason: str(o['reason'], `${at}.reason`), effective: num(o['effective'], `${at}.effective`) };
    });
  return { rungs, changes };
}

export function runStillShowpiece(bin: string, out: string, spec: LiveSpec): Live {
  const doc = join(out, 'still.json');
  writeFileSync(doc, JSON.stringify(stillShowpiece()));
  const call: JsonObject = {
    call: 'live', look: LOOK, frames: spec.frames, fps: 60, sessions: [{ session: 's', writer: WRITER, doc, size: [480, 320] }],
    events: (spec.events ?? []) as unknown as JsonValue,
    stub_meter: { writers: { [WRITER]: spec.charges as unknown as JsonValue } },
    stub_battery: spec.battery as unknown as JsonValue,
  };
  const args = ['run', '--backend', 'noop', ...(spec.planted ? ['--planted', spec.planted] : [])];
  const name = `deep-gpu ${args.join(' ')}`;
  const run = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls: [call] })}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const timedOut = run.error !== undefined && (run.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  if (run.error && !timedOut) throw Error(`${name}: ${run.error.message}`);
  expect(timedOut, `${name} finished within its timeout`).toBe(false);
  const stdout = run.stdout ?? '';
  expect(run.status, `${name} exited 0 (${run.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${name}: one output line per input line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} refused the scenario: ${shown(answer)}`).toBe(true);
  const [reply] = arr(answer['replies'], `${name}: replies`);
  return liveOf(obj(reply, `${name}: the live reply`), `${name}: the live call`);
}

export const said = (c: Change): string => `frame ${c.frame}: ${c.from} → ${c.to} (${c.reason}, from frame ${c.effective})`;

export function rungsDrawnOtherThan(live: Live, from: number, to: number, rung: string, why: string): string[] {
  const out: string[] = [];
  for (let n = from; n <= to; n++) {
    const drawn = live.rungs.get(n);
    if (drawn !== rung) out.push(`frame ${n} drew at ${drawn ?? 'nothing'} ${why}, not ${rung}`);
  }
  return out;
}
