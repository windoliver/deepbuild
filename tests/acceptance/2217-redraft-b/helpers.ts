import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const TIMEOUT = 3_600_000;

export const shown = (v: JsonValue | undefined, n = 1500): string => JSON.stringify(v)?.slice(0, n) ?? 'undefined';
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(typeof v === 'object' && v !== null && !Array.isArray(v), `${what} is an object, got ${shown(v, 600)}`).toBe(true);
  return v as JsonObject;
}
function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${shown(v, 600)}`).toBe(true);
  return v as JsonValue[];
}
const SHA = /^[0-9a-f]{64}$/;

function inconclusive(reason: string): never {
  return expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`the GPU layer draws these pixels on macOS's Metal device; this is ${process.platform}`);
}

const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);
const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));
const CARGO_ARGS = ['build', '--locked', '--bin', 'deep-gpu'];
function cargoBuildUnderLease(): string {
  const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
  const run = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', ...CARGO_ARGS], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  if (run.error) return `scripts/lease cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `scripts/lease cargo ${CARGO_ARGS.join(' ')} failed:\n${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(-4000)}`;
  return '';
}
export function useDeepGpu(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-2217-redraft-b-bin-'));
    error = cargoBuildUnderLease();
    if (error === '') copyFileSync(join(targetDir(), 'debug', exe('deep-gpu')), join(dir, exe('deep-gpu')));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(error, `the binary builds: scripts/lease cargo ${CARGO_ARGS.join(' ')}`).toBe('');
    return join(dir, exe('deep-gpu'));
  };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-2217-redraft-b-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export function runGpu(bin: string, out: string, calls: JsonObject[]): JsonObject[] {
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const timedOut = run.error !== undefined && (run.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  if (run.error && !timedOut) throw Error(`deep-gpu run: ${run.error.message}`);
  expect(timedOut, 'deep-gpu run finished within its timeout').toBe(false);
  const stdout = run.stdout ?? '';
  expect(run.status, `deep-gpu run exited 0 (${run.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, 'deep-gpu run: one output line per input line').toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, 'deep-gpu run: the answer');
  expect(answer['ok'], `deep-gpu run refused the scenario: ${shown(answer)}`).toBe(true);
  const replies = arr(answer['replies'], 'deep-gpu run: replies').map((r, i) => obj(r, `deep-gpu run: replies[${i}]`));
  expect(replies.length, 'deep-gpu run: one reply per call').toBe(calls.length);
  return replies;
}
export function answered(reply: JsonObject, what: string): JsonObject {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  expect(reply['code'], `${what} was answered, not refused: ${shown(reply)}`).toBeUndefined();
  return reply;
}
export function drewOneFrame(reply: JsonObject, what: string): JsonObject {
  answered(reply, what);
  const frames = arr(reply['frames'], `${what}: frames`);
  expect(frames.length, `${what}: one frame drawn`).toBe(1);
  const frame = obj(frames[0], `${what}: frames[0]`);
  expect(frame['final'], `${what}: its final target is written`).toMatch(SHA);
  return frame;
}

export function distinctRedValuesOfRow(out: string, hash: JsonValue | undefined, row: number, what: string): number[] {
  expect(hash, `${what} is written, named by a SHA-256`).toMatch(SHA);
  const file = readFileSync(join(out, `${hash as string}.f32`));
  expect(createHash('sha256').update(file).digest('hex'), `${what}'s file hashes to its name`).toBe(hash);
  expect(file.length, `${what} holds ${SIZE[0]} × ${SIZE[1]} f32 RGBA pixels`).toBe(SIZE[0] * SIZE[1] * 16);
  const values = Array.from({ length: SIZE[0] }, (_, x) => file.readFloatLE((row * SIZE[0] + x) * 16));
  return [...new Set(values)].sort((a, b) => a - b);
}

export function look(): JsonObject {
  return {
    id: 'look-2217-redraft-b', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'The #2217 redraft b acceptance look.',
    palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3', sand: '#e6d3a3' },
    roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone', sand: 'sand' },
    themes: { light: {}, dark: {} },
    fonts: {
      body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
      mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    },
    tone_map: 'none', exposure: 0, finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
    samples: { live: 1, export: 1, at_rest: 'none' }, filter: 'box', filter_px: 1, vary: ['pixel'], sequence: 'r2', motion_blur: 'none',
    status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
    status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
    min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
  };
}

export const SIZE: [number, number] = [512, 64];
export const ROW = 32;

export function penumbraDoc(softShadows: boolean): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'orthographic', position: [0.7, 5, -1], target: [0.7, 0, -1], view_width: 2 } },
    sky: { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } },
    white: { kind: 'material@1', params: { base_color: [1, 1, 1, 1], metallic: 0, specular_level: 0, roughness: 1 } },
    ground: { kind: 'mark.box@1', params: { size: [8, 0.2, 8] }, at: { pos: [0, -0.1, 0] }, material: 'white' },
    plate: { kind: 'mark.box@1', params: { size: [1, 0.02, 1] }, at: { pos: [0, 1, 0] }, material: 'white' },
    key: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: true, angle: 5 }, at: { rot: [-45, 0, 0] } },
  };
  const withIds: JsonObject = {};
  Object.entries(items).forEach(([key, item], order) => {
    withIds[key] = { id: key, name: key, order: `a${String(order).padStart(3, '0')}`, layer: 'main', ...item };
  });
  const id = softShadows ? 'penumbra-2217-soft' : 'penumbra-2217-soft-off';
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #2217 penumbra acceptance fixture.`, size: SIZE, camera: 'cam', transport: { span: '2s' },
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'work_product' }, layers: { main: { writer: 'agent:sess-alpha', title: 'main', order: 'a0' } },
    ...(softShadows ? { light_policy: { soft: { method: 'pcss' } } } : {}),
    items: withIds,
  };
}

export function writeDoc(dir: string, name: string, doc: JsonObject): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(doc));
  return path;
}
export const view3dCall = (doc: string): JsonObject =>
  ({ call: 'view3d', doc, look: look(), size: SIZE, class: 'export', fps: 30, from: 0, frames: 1, capture: 'every', targets: ['final', 'linear'] });
export const penumbraCall = (doc: string): JsonObject =>
  ({ call: 'relation', relation: 'penumbra', size: SIZE, frame: 0, fps: 30, sides: { ground: { doc, look: look() } } });
