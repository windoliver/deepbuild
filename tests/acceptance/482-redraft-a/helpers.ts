import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
type V3 = [number, number, number];
type Rgba = [number, number, number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');

export const AC3 = 'AC3 #482.c6e35a10';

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
export const shown = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 1500) ?? 'undefined';

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 40).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], names: readonly string[], what: string): void {
  expect(failures.length, `${what} fails this check, but the check found nothing wrong`).toBeGreaterThan(0);
  for (const name of names) {
    expect(failures.some((f) => f.includes(name)), `${what}: a failure names ${name}; the failures were:\n  ${failures.slice(0, 40).join('\n  ')}`).toBe(true);
  }
}
export function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`the GPU layer draws these pixels on macOS's Metal device; this is ${process.platform}`);
}

const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);
const targetDir = (): string => { const t = process.env['CARGO_TARGET_DIR']; return t ? resolve(REPO, t) : join(REPO, 'target'); };
const CARGO_ARGS = ['build', '--locked', '--bin', 'deep-gpu'];
function cargoBuild(): string {
  const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
  const run = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', ...CARGO_ARGS], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${CARGO_ARGS.join(' ')} failed:\n${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|scripts\/lease|throttle/.test(l)).join('\n').slice(0, 4000)}`;
  return '';
}
export function useGpu(): () => string {
  let dir = ''; let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-482-a-bin-'));
    error = cargoBuild();
    if (error === '') copyFileSync(join(targetDir(), 'debug', exe('deep-gpu')), join(dir, exe('deep-gpu')));
  }, 3_600_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => { expect(error, `the binary builds: cargo ${CARGO_ARGS.join(' ')}`).toBe(''); return join(dir, exe('deep-gpu')); };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-482-a-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export type GpuPlanted = 'lobe_fallback_reported_every_frame';
export function runGpu(bin: string, out: string, calls: JsonObject[], planted?: GpuPlanted): JsonObject[] {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${args.join(' ')}`;
  const run = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const timedOut = run.error !== undefined && (run.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  if (run.error && !timedOut) throw Error(`${name}: ${run.error.message}`);
  const stdout = run.stdout ?? '';
  expect(timedOut, `${name} finished within its timeout`).toBe(false);
  expect(run.status, `${name} exited 0 (${run.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '').map((l) => { try { return JSON.parse(l) as JsonValue; } catch { return l; } });
  expect(lines.length, `${name}: one output line per input line`).toBe(1);
  const answer = obj(lines[0], `${name}: the answer`);
  expect(answer['ok'], `${name} refused the scenario: ${shown(answer)}`).toBe(true);
  const replies = arr(answer['replies'], 'replies').map((r, i) => obj(r, `replies[${i}]`));
  expect(replies.length, 'one reply per call').toBe(calls.length);
  return replies;
}

export interface Frame { frame: number; pixelHash: string; notices: JsonObject[] }
export function framesOf(reply: JsonObject, what: string): Frame[] {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  expect(reply['code'], `${what} was answered, not refused: ${shown(reply)}`).toBeUndefined();
  return arr(reply['frames'], `${what}: frames`).map((v, i) => {
    const f = obj(v, `${what}: frames[${i}]`);
    expect(f['pixel_hash'], `${what}: frames[${i}] has a pixel hash`).toMatch(/^[0-9a-f]{64}$/);
    const notices = f['notices'] === undefined ? [] : arr(f['notices'], `${what}: frames[${i}].notices`).map((n, k) => obj(n, `${what}: frames[${i}].notices[${k}]`));
    return { frame: f['frame'] as number, pixelHash: f['pixel_hash'] as string, notices };
  });
}

const STATUS: JsonObject = { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' };
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
const PLAIN_LOOK: JsonObject = {
  id: 'look-482-redraft-a', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #482 redraft a acceptance look.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3', sand: '#e6d3a3' },
  roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone', sand: 'sand' }, themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
  status: { ...STATUS }, status_treatment: { core_min_px: 4, glyph: { ...GLYPHS } }, min_distance: 0.1,
  attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
};

const SIZE: [number, number] = [320, 200];
export const EFFECTS_OFF = 'effects_off';
export function view3dCall(doc: string, frames: number, rung: typeof EFFECTS_OFF | null): JsonObject {
  return { call: 'view3d', doc, look: PLAIN_LOOK, size: SIZE, frames, capture: [0], ...(rung ? { rung } : {}) };
}

function sessionDoc(id: string, items: Record<string, JsonObject>): JsonObject {
  const withIds: JsonObject = {};
  let order = 0;
  for (const [key, item] of Object.entries(items)) withIds[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, layer: 'main', ...item };
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #482 redraft a acceptance fixture.`, size: SIZE, camera: 'cam', transport: { span: '4s' },
    requires: { modules: { scene3d: '^1' } }, layers: { main: { writer: 'agent:sess-482-a', title: 'Main', order: 'a0' } }, items: withIds,
  };
}
const camera = (position: V3): JsonObject => ({ kind: 'camera@1', params: { projection: 'perspective', position, target: [0, 0, 0], fov: 40, near: 0.05, far: 50 } });
const material = (params: JsonObject): JsonObject => ({ kind: 'material@1', params });
const sun = (rot: V3): JsonObject => ({ kind: 'light.sun@1', params: { illuminance: Math.PI, color: [1, 1, 1], shadow: false }, at: { rot } });
const DARK_SKY: JsonObject = { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } };

const SKIN_COLOR: Rgba = [0.9, 0.5, 0.4, 1];
const SUBSURFACE: JsonObject = { weight: 1, color: SKIN_COLOR, radius: [0.0036, 0.0014, 0.0007], thin: false };
const WRAP_STAND_IN: JsonObject = { kind: 'wrap', amount: 1, color: SKIN_COLOR };
export const SKIN_ITEMS = ['cheek', 'chin'] as const;
export function skinDoc(id: string, lobe: 'subsurface' | 'wrap' | 'none'): JsonObject {
  const fields: JsonObject = lobe === 'subsurface' ? { subsurface: SUBSURFACE } : lobe === 'wrap' ? { translucency: WRAP_STAND_IN } : {};
  const ball = (x: number): JsonObject => ({ kind: 'ball@1', params: { radius: 0.1, segments: 256 }, at: { pos: [x, 0, 0] }, material: 'skin' });
  return sessionDoc(id, {
    cam: camera([0, 0, 0.9]), sky: DARK_SKY, key: sun([0, 90, 0]),
    skin: material({ base_color: [1, 1, 1, 1], metallic: 0, roughness: 1, specular_level: 0, ...fields }),
    [SKIN_ITEMS[0]]: ball(-0.13), [SKIN_ITEMS[1]]: ball(0.13),
  });
}

const HAIR: JsonObject = { melanin: 0.3, redness: 0, roughness: 0.3, azimuthal_roughness: 0.3, tilt: 2, ior: 1.55 };
const CARD_ANISOTROPY: JsonObject = { strength: 0.8, rotation: 0 };
export const CARD_ITEM = 'card';
export function cardDoc(id: string, lobe: 'hair' | 'anisotropy' | 'none'): JsonObject {
  const fields: JsonObject = lobe === 'hair' ? { anisotropy: CARD_ANISOTROPY, hair: HAIR } : lobe === 'anisotropy' ? { anisotropy: CARD_ANISOTROPY } : {};
  return sessionDoc(id, {
    cam: camera([0, 0, 0.9]), sky: DARK_SKY, key: sun([0, 0, 0]),
    card_hair: material({ base_color: [0.3, 0.18, 0.1, 1], metallic: 0, roughness: 0.3, ...fields }),
    [CARD_ITEM]: { kind: 'plate@1', params: { grid: [1, 1], size: [0.3, 0.3], two_sided: true }, at: { pos: [0, 0, 0], rot: [90, 0, 0] }, material: 'card_hair' },
  });
}
