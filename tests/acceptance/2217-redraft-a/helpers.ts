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
export const AC4 = 'AC4 #2217.daa67e1b';
export const TIMEOUT = 3_600_000;
export const SIZE: [number, number] = [512, 64];
export const ROW = 32;

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const shown = (v: JsonValue | undefined, n = 1500): string => JSON.stringify(v)?.slice(0, n) ?? 'undefined';
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${shown(v, 600)}`).toBe(true);
  return v as JsonObject;
}
export function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string, got ${shown(v, 600)}`).toBe('string');
  return v as string;
}
const SHA = /^[0-9a-f]{64}$/;
const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

export function inconclusive(reason: string): never {
  return expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`the GPU layer draws these pixels on macOS's Metal device; this is ${process.platform}`);
}

const CARGO_ARGS = ['build', '--locked', '--bin', 'deep-gpu'];
const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));
function cargoBuild(): string {
  const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
  const run = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', ...CARGO_ARGS], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${CARGO_ARGS.join(' ')} failed:\n${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(-4000)}`;
  return '';
}
export function useBinary(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-2217-redraft-a-bin-'));
    error = cargoBuild();
    if (error === '') copyFileSync(join(targetDir(), 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(error, `the binary builds: cargo ${CARGO_ARGS.join(' ')}`).toBe('');
    return join(dir, 'deep-gpu');
  };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-2217-redraft-a-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export function runGpu(bin: string, out: string, calls: JsonObject[]): JsonObject[] {
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const timedOut = run.error !== undefined && (run.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  if (run.error && !timedOut) throw Error(`deep-gpu run: ${run.error.message}`);
  expect(timedOut, 'deep-gpu run finished within its timeout').toBe(false);
  const stdout = run.stdout ?? '';
  expect(run.status, `deep-gpu run exited 0 (${run.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, 'deep-gpu run: one output line per input line').toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, 'deep-gpu run: the answer');
  expect(answer['ok'], `deep-gpu run refused the scenario: ${shown(answer)}`).toBe(true);
  const replies = (answer['replies'] as JsonValue[]).map((r, i) => obj(r, `deep-gpu run: replies[${i}]`));
  expect(replies.length, 'deep-gpu run: one reply per call').toBe(calls.length);
  return replies;
}
export function answered(reply: JsonObject, what: string): JsonObject {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  expect(reply['code'], `${what} was answered, not refused: ${shown(reply)}`).toBeUndefined();
  return reply;
}

export function rowOfLinear(out: string, hash: JsonValue | undefined, y: number, what: string): number[] {
  expect(hash, `${what} is written, named by a SHA-256`).toMatch(SHA);
  const file = readFileSync(join(out, `${hash as string}.f32`));
  expect(sha256(file), `${what}'s file hashes to its name`).toBe(hash);
  expect(file.length, `${what} holds ${SIZE[0]} × ${SIZE[1]} f32 RGBA pixels`).toBe(SIZE[0] * SIZE[1] * 16);
  return Array.from({ length: SIZE[0] }, (_, x) => file.readFloatLE((y * SIZE[0] + x) * 16));
}
export const distinctValues = (row: readonly number[]): number[] => [...new Set(row)].sort((a, b) => a - b);

export function look(): JsonObject {
  return {
    id: 'look-2217-redraft-a', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'The #2217 redraft a acceptance look.',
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

export function penumbraDoc(soft: boolean): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'orthographic', target: [0.7, 0, -1], orbit: { azimuth: 0, elevation: 90, distance: 10 }, view_width: 2 } },
    sky: { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } },
    white: { kind: 'material@1', params: { base_color: [1, 1, 1, 1], metallic: 0, specular_level: 0, roughness: 1 } },
    ground: { kind: 'mark.box@1', params: { size: [8, 0.2, 8] }, at: { pos: [0, -0.1, 0] }, material: 'white' },
    plate: { kind: 'mark.box@1', params: { size: [1, 0.02, 1] }, at: { pos: [0, 1, 0] }, material: 'white' },
    key: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: true, angle: 5 }, at: { rot: [-45, 0, 0] } },
  };
  const id = `penumbra-2217-soft-${soft ? 'on' : 'off'}`;
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #2217 redraft a acceptance fixture.`, size: SIZE, camera: 'cam', transport: { span: '2s' },
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'work_product' }, layers: { main: { writer: 'agent:sess-alpha', title: 'main', order: 'a0' } },
    ...(soft ? { light_policy: { soft: { method: 'pcss' } } } : {}),
    items: Object.fromEntries(Object.entries(items).map(([key, item], i) => [key, { id: key, name: key, order: `a${String(i).padStart(3, '0')}`, layer: 'main', ...item }])),
  };
}
export function writeDoc(dir: string, doc: JsonObject): string {
  const path = join(dir, `${doc['id'] as string}.json`);
  writeFileSync(path, JSON.stringify(doc));
  return path;
}

export const view3dCall = (doc: string): JsonObject =>
  ({ call: 'view3d', doc, look: look(), size: SIZE, class: 'export', fps: 30, from: 0, frames: 1, capture: 'every', targets: ['final'] });
export const penumbraCall = (doc: string): JsonObject =>
  ({ call: 'relation', relation: 'penumbra', size: SIZE, frame: 0, fps: 30, sides: { ground: { doc, look: look() } } });

export function drew(reply: JsonObject, what: string): void {
  answered(reply, what);
  const frames = reply['frames'] as JsonValue[];
  expect(Array.isArray(frames) && frames.length === 1, `${what}: one frame drawn, got ${shown(reply, 600)}`).toBe(true);
  expect(obj(frames[0], `${what}: frames[0]`)['final'], `${what}: its final target is written`).toMatch(SHA);
}
