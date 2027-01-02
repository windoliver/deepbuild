import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V3 = [number, number, number];
export type Size = [number, number];

export const AC2 = 'AC2 #4015.0c6109ff';
export const TIMEOUT = 7_200_000;
const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const BUILD_WAIT_MINUTES = '60';
export const SDF_FALLBACK = 'sdf_fallback';
const RAY_QUERY = 'ray_query';

const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');
export const shown = (v: JsonValue | undefined): string => tilde(JSON.stringify(v)?.slice(0, 1500) ?? 'undefined');
export const fmt = (x: number): string => String(Number(x.toPrecision(4)));
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(typeof v === 'object' && v !== null && !Array.isArray(v), `${what} is an object: ${shown(v)}`).toBe(true);
  return v as JsonObject;
}
function objs(v: JsonValue | undefined, what: string): JsonObject[] {
  expect(Array.isArray(v), `${what} is a list: ${shown(v)}`).toBe(true);
  return (v as JsonValue[]).map((x, i) => obj(x, `${what}[${i}]`));
}
export function none(problems: readonly string[], what: string): void {
  expect(problems, `${what}:\n  ${problems.join('\n  ')}`).toEqual([]);
}
export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${tilde(reason)}; this is not a pass`);
}

const RUSTUP = '/opt/homebrew/opt/rustup/bin';
const TARGET = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
function buildWithTestSeam(): string {
  const args = ['cargo', 'build', '--locked', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu', '--features', 'test-seam'];
  const run = spawnSync(join(REPO, 'scripts', 'lease'), args, {
    cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024,
    env: {
      ...process.env, CARGO_TARGET_DIR: TARGET, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
      DEEP_LEASE_WAIT: process.env['DEEP_LEASE_WAIT'] ?? BUILD_WAIT_MINUTES, ...(existsSync(RUSTUP) ? { PATH: `${RUSTUP}:${process.env['PATH'] ?? ''}` } : {}),
    },
  });
  if (run.status === 0) return '';
  const said = tilde(`${run.error?.message ?? ''}\n${run.stdout ?? ''}\n${run.stderr ?? ''}`).slice(-4000);
  return `${/no grant/i.test(said) ? 'INCONCLUSIVE: the build got no grant' : 'the build failed'}: ${said}`;
}
export function useGpu(): () => string {
  let dir = ''; let error = 'the build did not run';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-4015c-bin-'));
    error = buildWithTestSeam();
    if (error === '') copyFileSync(join(TARGET, 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => { expect(error, 'deep-gpu builds with the test seam').toBe(''); return join(dir, 'deep-gpu'); };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-4015c-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}
export function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

const HARDWARE_YES = { hardware: 'yes', emulated: 'no' };
export function runWithRayQueriesWithheld(bin: string, out: string, calls: JsonObject[]): JsonObject[] {
  if (process.platform !== 'darwin') inconclusive(`the corner draws on macOS's Metal device; this is ${process.platform}`);
  const args = ['run', '--withhold', RAY_QUERY, '--ray-verdicts', writeJson(out, 'verdicts', HARDWARE_YES)];
  const name = `deep-gpu ${tilde(args.join(' '))}`;
  const run = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls: [{ call: 'adapter' }, ...calls] })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 3_000_000, killSignal: 'SIGKILL' });
  expect(run.status, `${name} exited 0 (${run.signal ?? run.error?.message ?? 'no signal'}); it wrote ${tilde((run.stdout ?? '').slice(0, 1500))} and ${tilde((run.stderr ?? '').slice(-3000))}`).toBe(0);
  const answer = obj(JSON.parse(run.stdout) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} answered the run: ${shown(answer)}`).toBe(true);
  const [adapter, ...replies] = objs(answer['replies'], `${name}: replies`);
  const granted = adapter!['granted']; const withheld = adapter!['withheld'];
  expect(Array.isArray(withheld) && withheld.includes(RAY_QUERY), `${name}: the adapter reports ${RAY_QUERY} withheld (${shown(withheld)})`).toBe(true);
  expect(Array.isArray(granted) && !granted.includes(RAY_QUERY), `${name}: the device is granted no ${RAY_QUERY} (${shown(granted)})`).toBe(true);
  expect(replies.length, `${name}: one reply per call`).toBe(calls.length);
  return replies;
}

export function drawnFrames(reply: JsonObject, what: string): JsonObject[] {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  expect(reply['code'], `${what} was drawn, not refused: ${shown(reply)}`).toBeUndefined();
  return objs(reply['frames'], `${what}: frames`);
}
export function receiptLight(reply: JsonObject, what: string): JsonValue | undefined {
  return obj(reply['receipt'], `${what}: the receipt`)['light'];
}
export function lastAt(frames: readonly JsonObject[], n: number, what: string): JsonObject {
  const f = frames.filter((x) => x['frame'] === n).at(-1);
  expect(f, `${what}: frame ${n} is in the reply`).toBeDefined();
  return f!;
}
export function pixelHash(frame: JsonObject, what: string): string {
  expect(frame['pixel_hash'], `${what}: the pixel hash`).toMatch(/^[0-9a-f]{64}$/);
  return String(frame['pixel_hash']);
}

export type Pixels = (x: number, y: number) => V3;
function floatTarget(out: string, frame: JsonObject, target: string, size: Size, channels: readonly number[], what: string): Pixels {
  expect(frame[target], `${what}: the ${target} target is written, named by a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  const file = readFileSync(join(out, `${String(frame[target])}.f32`));
  expect(createHash('sha256').update(file).digest('hex'), `${what}: the ${target} target's file hashes to its name`).toBe(frame[target]);
  const perPixel = file.length / (size[0] * size[1] * 4);
  expect(channels.includes(perPixel), `${what}: the ${target} target holds ${size[0]} × ${size[1]} f32 pixels of ${channels.join(' or ')} channels (${file.length} bytes)`).toBe(true);
  return (x, y) => { const o = (y * size[0] + x) * perPixel * 4; return [file.readFloatLE(o), file.readFloatLE(o + 4), file.readFloatLE(o + 8)]; };
}
export const linearOf = (out: string, frame: JsonObject, size: Size, what: string): Pixels => floatTarget(out, frame, 'linear', size, [4], what);
export const normalOf = (out: string, frame: JsonObject, size: Size, what: string): Pixels => floatTarget(out, frame, 'normal', size, [3, 4], what);
export const luminance = ([r, g, b]: V3): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;

const STATUS: JsonObject = {
  pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464',
};
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
export function look(exportSamples: number): JsonObject {
  return {
    id: 'look-4015c', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #4015 acceptance look: no tone map, no bloom, no screen-space occlusion, an exposure of scale 1.',
    palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3' }, roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone' }, themes: { light: {}, dark: {} },
    fonts: {
      body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
      mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    },
    tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
    status: STATUS, status_treatment: { core_min_px: 4, glyph: GLYPHS }, min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
    samples: { live: 1, export: exportSamples, at_rest: 'none' }, filter: 'box', filter_px: 1, vary: ['pixel'], sequence: 'r2', motion_blur: 'none',
    history: { mode: 'antialias', window: 8 },
  };
}
