import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
type Size = [number, number];
export type Planted = 'missing_lobe_turned_on';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

export const AC3 = 'AC3 #486.d12f88ca';
export const AC4 = 'AC4 #486.5d0001c4';

function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export const shown = (value: JsonValue | undefined): string => JSON.stringify(value)?.slice(0, 2000) ?? 'undefined';
function objectsAt(value: JsonValue | undefined, what: string): JsonObject[] {
  expect(Array.isArray(value) && value.every(isObject), `${what} is a list of objects, got ${shown(value)}`).toBe(true);
  return value as JsonObject[];
}

export function hasWord(text: string, word: string): boolean {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^A-Za-z0-9_])${escaped}($|[^A-Za-z0-9_])`).test(text);
}
export function issueNames(issue: JsonObject, word: string): boolean {
  const fields: string[] = [];
  for (const key of ['path', 'step', 'item', 'output', 'operator', 'material', 'what', 'message']) if (typeof issue[key] === 'string') fields.push(issue[key] as string);
  if (Array.isArray(issue['ids'])) for (const id of issue['ids']) if (typeof id === 'string') fields.push(id);
  return fields.some((field) => hasWord(field, word));
}

function buildDeepGpu(): string {
  const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
  const run = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-gpu'], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  if (run.error) return `BLOCKED: cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `BLOCKED: cargo build --locked --bin deep-gpu failed:\n${run.stderr.split('\n').filter((line) => !/Blocking waiting|Compiling|Finished/.test(line)).join('\n').slice(-4000)}`;
  return '';
}
export function useDeepGpu(): () => string {
  let copied = '';
  let path = '';
  let error = 'BLOCKED: deep-gpu was not built before the tests';
  beforeAll(() => {
    const supplied = process.env['DEEP_BIN_DIR'];
    if (supplied !== undefined) {
      path = join(resolve(supplied), 'deep-gpu');
      error = existsSync(path) ? '' : `BLOCKED: DEEP_BIN_DIR holds no deep-gpu (${path})`;
      return;
    }
    error = buildDeepGpu();
    if (error !== '') return;
    const target = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
    copied = mkdtempSync(join(tmpdir(), 'deep-486-264b-bin-'));
    path = join(copied, 'deep-gpu');
    copyFileSync(join(target, 'debug', 'deep-gpu'), path);
  }, 3_600_000);
  afterAll(() => { if (copied) rmSync(copied, { recursive: true, force: true }); copied = ''; });
  return () => { expect(error, 'deep-gpu is there to run').toBe(''); return path; };
}
export function useTempDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-486-264b-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}
function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

const STATUS: JsonObject = { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' };
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
const LOOK: JsonObject = {
  id: 'look-486-264b', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #486 acceptance look.',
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

const VIEW: Size = [320, 320];
const OPERATOR_NS_PER_PX = 1;
const WRITER = 'agent:sess-486';

export function sessionPayload(title: string, items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  const ordered: JsonObject = {};
  Object.entries(items).forEach(([key, item], index) => { ordered[key] = { id: key, name: key, order: `a${String(index).padStart(3, '0')}`, ...item }; });
  return {
    format: 1, profile: 'scene', title, description: `${title}: a #486 acceptance fixture.`, size: VIEW, camera: 'cam', transport: { span: '4s' },
    requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'showpiece' }, ...extra, items: ordered,
  };
}
export const CAMERA: JsonObject = { kind: 'camera@1', params: { projection: 'perspective', position: [0, -1.1, 0.75], target: [0, 0, 0], fov: 42, near: 0.05, far: 50 } };
export const SUN: JsonObject = { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-20, 60, 0] } };
export const STUDIO_SKY: JsonObject = {
  kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0], environment: { from: 'studio', intensity: 1 } },
};
export const material = (params: JsonObject, op: string): JsonObject => ({ kind: 'material@1', params: { ...params, op } });
export const plate = (mat: string): JsonObject => ({ kind: 'mark.box@1', params: { size: [1, 1, 0.01] }, at: { pos: [0, 0, -0.005] }, material: mat });
export function materialOperator(about: string, steps: JsonObject, outputs: JsonObject): JsonObject {
  return { kind: 'gpu.material@1', params: { origin: 'composed', about, inputs: {}, steps, outputs, cost: { ns_per_px: OPERATOR_NS_PER_PX } } };
}
export const f32 = (value: number): JsonObject => ({ op: 'const@1', args: { value, type: 'f32' } });
export const showToggle = (part: string): JsonObject => ({ kind: 'toggle', class: 'document', label: `Show ${part}`, role: 'switch', binds: [`items/${part}/visible`], default: false });
export const bumpCall = (height: string): JsonObject => ({ op: 'use@1', args: { name: 'core.bump@1', height, strength: 1 } });

interface Created { items: string[]; featureSet: string }
interface ViewRow { frame: number; session: string; drawn: boolean; created: Created[] }
export interface Live { views: ViewRow[]; sessions: JsonObject[] }
interface LiveSession { session: string; payload: JsonObject }
interface ShowAt { frame: number; session: string; control: string }

export function playLive(bin: string, out: string, frames: number, sessions: LiveSession[], shows: ShowAt[], planted?: Planted): Live {
  const call: JsonObject = {
    call: 'live', look: LOOK, fps: 30, frames,
    sessions: sessions.map((s) => ({ session: s.session, doc: writeJson(out, s.session, s.payload), size: VIEW, writer: WRITER })),
    events: shows.map((s) => ({ frame: s.frame, input: { session: s.session, control: s.control, value: true } })),
  };
  const args = ['run', '--backend', 'noop', ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${args.join(' ')}`;
  const run = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls: [call] })}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 1_200_000, killSignal: 'SIGKILL' });
  expect(run.error, `${name} ran and finished within 20 minutes: ${run.error?.message}`).toBeUndefined();
  expect(run.status, `${name} exited 0; stdout: ${run.stdout.slice(0, 2000)}; stderr: ${run.stderr.slice(-3000)}`).toBe(0);
  const lines = run.stdout.split('\n').filter((line) => line !== '');
  expect(lines.length, `${name} answered one line`).toBe(1);
  const answer = JSON.parse(lines[0]!) as JsonObject;
  expect(answer['ok'], `${name} took the call: ${shown(answer)}`).toBe(true);
  const [reply] = objectsAt(answer['replies'], `${name}: replies`);
  expect(reply?.['code'], `${name}: live answered, refusing nothing: ${shown(reply)}`).toBeUndefined();
  const views: ViewRow[] = [];
  for (const frame of objectsAt(reply!['frames'], 'live: frames')) {
    for (const view of objectsAt(frame['views'], `live: frame ${shown(frame['frame'])}'s views`)) {
      views.push({
        frame: frame['frame'] as number, session: String(view['session']), drawn: view['drawn'] === true,
        created: objectsAt(view['created'], `live: frame ${shown(frame['frame'])}'s created rows`).map((c) => ({ items: Array.isArray(c['items']) ? c['items'].map(String) : [], featureSet: String(c['feature_set']) })),
      });
    }
  }
  return { views, sessions: objectsAt(reply!['sessions'], 'live: sessions') };
}
export function sessionRow(live: Live, session: string): JsonObject {
  const row = live.sessions.find((s) => s['session'] === session);
  expect(row, `live reports a row for ${session}: ${shown(live.sessions)}`).toBeDefined();
  return row!;
}
export const errorsOf = (row: JsonObject): JsonObject[] => (Array.isArray(row['issues']) ? row['issues'].filter(isObject) : []);
export const firstFrame = (live: Live, session: string): number | null => live.views.find((v) => v.session === session)?.frame ?? null;
