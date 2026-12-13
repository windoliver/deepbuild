import { spawnSync } from 'node:child_process';
import { accessSync, constants, copyFileSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
type Size = [number, number];
type V3 = [number, number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const MIB = 1024 * 1024;

export const AC = { 3: 'AC3 #486.d12f88ca', 4: 'AC4 #486.5d0001c4' } as const;

function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export const shown = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 1500) ?? 'undefined';
function obj(value: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(value), `${what} is an object, got ${shown(value)}`).toBe(true);
  return value as JsonObject;
}
function arr(value: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(value), `${what} is an array, got ${shown(value)}`).toBe(true);
  return value as JsonValue[];
}
const objs = (v: JsonValue | undefined, what: string): JsonObject[] => arr(v, what).map((x, i) => obj(x, `${what}[${i}]`));
function str(value: JsonValue | undefined, what: string): string {
  expect(typeof value, `${what} is a string, got ${shown(value)}`).toBe('string');
  return value as string;
}

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 40).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], names: readonly string[], what: string): void {
  expect(failures.length, `${what} fails this check, but the check found nothing wrong`).toBeGreaterThan(0);
  for (const name of names) {
    expect(failures.some((f) => hasWord(f, name)), `${what}: a failure names ${name}; the failures were:\n  ${failures.slice(0, 40).join('\n  ')}`).toBe(true);
  }
}
function hasWord(text: string, word: string): boolean {
  const esc = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^A-Za-z0-9_])${esc}($|[^A-Za-z0-9_])`).test(text);
}
export function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

const BUILD = ['build', '--locked', '--bin', 'deep-gpu'];
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));
const runnable = (path: string): boolean => { try { accessSync(path, constants.X_OK); return true; } catch { return false; } };
function cargoBuild(): string {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
    CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    NO_COLOR: '1',
    PATH: [...(existsSync(RUSTUP_BIN) ? [RUSTUP_BIN] : []), process.env['PATH'] ?? ''].join(delimiter),
  };
  const run = spawnSync('cargo', BUILD, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, env });
  if (run.error && (run.error as NodeJS.ErrnoException).code === 'ENOENT') return 'BLOCKED: cargo is not on this machine';
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${BUILD.join(' ')} failed:\n${(run.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Checking|Finished|Downloaded|Downloading|Updating|Locking/.test(l)).join('\n').slice(-4000)}`;
  return '';
}
export function useGpu(): () => string {
  let dir = '';
  let problem = 'deep-gpu was not built';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-486-264a-bin-'));
    const supplied = process.env['DEEP_BIN_DIR'];
    problem = supplied ? '' : cargoBuild();
    const from = join(supplied ? resolve(supplied) : join(targetDir(), 'debug'), 'deep-gpu');
    if (problem === '' && runnable(from)) copyFileSync(from, join(dir, 'deep-gpu'));
    else if (problem === '') problem = `BLOCKED: no deep-gpu to run at ${from}`;
  }, 3_600_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    if (problem.startsWith('BLOCKED:')) expect.fail(`${problem}; this is not a pass`);
    expect(problem, `deep-gpu builds: cargo ${BUILD.join(' ')}`).toBe('');
    return join(dir, 'deep-gpu');
  };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-486-264a-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export type Planted = 'missing_lobe_turned_on';
export function runNoop(bin: string, out: string, call: JsonObject, planted?: Planted): JsonObject {
  const args = ['run', '--backend', 'noop', ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${args.join(' ')}`;
  const run = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls: [call] })}\n`, encoding: 'utf8', maxBuffer: 256 * MIB, timeout: 1_200_000, killSignal: 'SIGKILL' });
  const timedOut = (run.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT';
  if (timedOut) expect.fail(`INCONCLUSIVE: ${name} had not ended after 1,200 s and was stopped; this is not a pass`);
  if (run.error) throw Error(`${name}: ${run.error.message}`);
  const stdout = run.stdout ?? '';
  expect(run.status, `${name} exited 0 (${run.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${name}: one answer line for the one scenario line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} took the scenario: ${shown(answer)}`).toBe(true);
  const replies = objs(answer['replies'], `${name}: replies`);
  expect(replies.length, `${name}: one reply for the one call`).toBe(1);
  const reply = replies[0]!;
  expect(reply['code'], `${name} answered the live call rather than refusing it: ${shown(reply)}`).toBeUndefined();
  return reply;
}

const STATUS: JsonObject = { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' };
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
const LOOK: JsonObject = {
  id: 'look-486-264a', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #486 redraft acceptance look.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3', sand: '#e6d3a3' },
  roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone', sand: 'sand' }, themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ao: 'none', ground_3d: { kind: 'none' },
  status: STATUS, status_treatment: { core_min_px: 4, glyph: GLYPHS }, min_distance: 0.1,
  attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
};

const WRITER = 'agent:sess-486-264a';
export const VIEW: Size = [320, 320];
const OPERATOR_NS_PER_PX = 0.25;

export function sceneDoc(title: string, items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  const named: JsonObject = {};
  let order = 0;
  for (const [key, item] of Object.entries(items)) named[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, ...item };
  return {
    format: 1, profile: 'scene', title, description: `${title}: a #486 redraft acceptance fixture.`, size: VIEW, camera: 'cam', transport: { span: '4s' },
    requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'showpiece' }, ...extra, items: named,
  };
}
const camera = (position: V3, target: V3, fov: number): JsonObject => ({ kind: 'camera@1', params: { projection: 'perspective', position, target, fov, near: 0.05, far: 50 } });
export const material = (params: JsonObject, op: string): JsonObject => ({ kind: 'material@1', params: { ...params, op } });
const sun = (illuminance: number, rot: V3): JsonObject => ({ kind: 'light.sun@1', params: { illuminance, color: [1, 1, 1], shadow: false }, at: { rot } });
const BLACK_SKY = { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] };
export const STUDIO_LIGHT = (): Record<string, JsonObject> => ({
  cam: camera([0, -1.1, 0.75], [0, 0, 0], 42),
  sky: { kind: 'sky@1', params: { ...BLACK_SKY, environment: { from: 'studio', intensity: 1 } } },
  sun: sun(3, [-20, 60, 0]),
});
export const FRONT_LIGHT = (): Record<string, JsonObject> => ({
  cam: camera([0, 0, 2.6], [0, 0, 0], 50),
  sky: { kind: 'sky@1', params: BLACK_SKY },
  sun: sun(Math.PI, [0, 0, 0]),
});
export const plate = (mat: string): JsonObject => ({ kind: 'mark.box@1', params: { size: [1, 1, 0.01] }, at: { pos: [0, 0, -0.005] }, material: mat });

export function materialOp(about: string, steps: JsonObject, outputs: JsonObject): JsonObject {
  return { kind: 'gpu.material@1', params: { origin: 'composed', about, inputs: {}, steps, outputs, cost: { ns_per_px: OPERATOR_NS_PER_PX } } };
}
export const f32 = (value: number): JsonObject => ({ op: 'const@1', args: { value, type: 'f32' } });
export const UV: JsonObject = {
  uv: { op: 'uv0@1', args: {} },
  u: { op: 'split@1', args: { x: 'uv', pick: 'x' } },
  v: { op: 'split@1', args: { x: 'uv', pick: 'y' } },
};
export function leftOfHalf(left: number, right: number): JsonObject {
  return { ...UV, half: f32(0.5), at_left: { op: 'lt@1', args: { a: 'u', b: 'half' } }, wl: f32(left), wr: f32(right), w: { op: 'select@1', args: { f: 'wr', t: 'wl', cond: 'at_left' } } };
}
export const bumpCall = (height: string): JsonObject => ({ op: 'use@1', args: { name: 'core.bump@1', height, strength: 1 } });

interface LiveSession { session: string; doc: string; size: Size }
export const liveCall = (frames: number, sessions: LiveSession[], events: JsonObject[]): JsonObject =>
  ({ call: 'live', look: LOOK, fps: 30, frames, sessions: sessions.map((s) => ({ ...s, writer: WRITER })), events });
export const showAt = (frame: number, session: string, control: string): JsonObject => ({ frame, input: { session, control, value: true } });
export const showToggle = (part: string): JsonObject => ({ kind: 'toggle', class: 'document', label: `Show ${part}`, role: 'switch', binds: [`items/${part}/visible`], default: false });
export const TURN_ON = 3;

interface Created { items: string[]; feature_set: string; target: string }
interface ViewRow { frame: number; session: string; drawn: boolean; created: Created[] }
export interface Live { views: ViewRow[]; sessions: JsonObject[] }
export function liveOf(reply: JsonObject, what: string): Live {
  const views: ViewRow[] = [];
  for (const [i, f] of objs(reply['frames'], `${what}: frames`).entries()) {
    const frame = f['frame'] as number;
    for (const [j, v] of objs(f['views'], `${what}: frames[${i}].views`).entries()) {
      const at = `${what}: frames[${i}].views[${j}]`;
      views.push({
        frame, session: str(v['session'], `${at}.session`), drawn: v['drawn'] === true,
        created: objs(v['created'], `${at}.created`).map((c, k) => ({
          items: arr(c['items'], `${at}.created[${k}].items`).map((x) => String(x)), feature_set: String(c['feature_set']), target: String(c['target']),
        })),
      });
    }
  }
  return { views, sessions: objs(reply['sessions'], `${what}: sessions`) };
}
export function sessionRow(live: Live, session: string): JsonObject {
  const s = live.sessions.find((x) => x['session'] === session);
  expect(s, `the live reply has a row for ${session}: ${shown(live.sessions)}`).toBeDefined();
  return s!;
}
export const firstDrawn = (live: Live, session: string): number | null => live.views.find((v) => v.session === session && v.drawn)?.frame ?? null;
export const issuesOf = (row: JsonObject): JsonObject[] => (Array.isArray(row['issues']) ? row['issues'].filter(isObject) : []);
export function issueNames(issue: JsonObject, word: string): boolean {
  const fields: string[] = [];
  for (const k of ['path', 'step', 'item', 'output', 'operator', 'material', 'what', 'message']) if (typeof issue[k] === 'string') fields.push(issue[k] as string);
  if (Array.isArray(issue['ids'])) for (const id of issue['ids']) if (typeof id === 'string') fields.push(id);
  return fields.some((f) => hasWord(f, word));
}
