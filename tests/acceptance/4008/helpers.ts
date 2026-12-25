import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';
import { EYE_DISTANCE, FOV, type Size, type V3 } from './reference.ts';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const AC = {
  1: 'AC1 #4008.a65e7200',
  2: 'AC2 #4008.2a329b61',
  3: 'AC3 #4008.3f2d5df1',
  4: 'AC4 #4008.d3d5d338',
} as const;
export const TIMEOUT = 7_200_000;
const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const BUILD_WAIT_MINUTES = '60';

const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');
const shown = (v: unknown): string => tilde((JSON.stringify(v) ?? String(v)).slice(0, 1500));
const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object: ${shown(v)}`).toBe(true);
  return v as JsonObject;
}
export function objs(v: JsonValue | undefined, what: string): JsonObject[] {
  expect(Array.isArray(v), `${what} is a list: ${shown(v)}`).toBe(true);
  return (v as JsonValue[]).map((x, i) => obj(x, `${what}[${i}]`));
}
export function count(v: JsonValue | undefined, what: string): number {
  expect(Number.isInteger(v), `${what} is a whole number: ${shown(v)}`).toBe(true);
  return v as number;
}
export function none(problems: readonly string[], what: string): void {
  expect(problems, `${what}:\n  ${problems.join('\n  ')}`).toEqual([]);
}
export function failsSaying(problems: readonly string[], said: readonly string[], what: string): void {
  for (const s of said) expect(problems.some((p) => p.includes(s)), `${what} fails the check, saying "${s}"; the check said:\n  ${problems.join('\n  ')}`).toBe(true);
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
    dir = mkdtempSync(join(tmpdir(), 'deep-4008-bin-'));
    error = buildWithTestSeam();
    if (error === '') copyFileSync(join(TARGET, 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => { expect(error, 'deep-gpu builds with the test seam').toBe(''); return join(dir, 'deep-gpu'); };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-4008-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => dir;
}
export function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

export type Planted = 'slabs_unattenuated' | 'slab_absorption_ignored' | 'slab_depth_unchecked' | 'warms_per_item';
function runCalls(bin: string, out: string, calls: JsonObject[], lane: string[], planted: Planted | undefined): JsonObject[] {
  const args = ['run', ...lane, ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${tilde(args.join(' '))}`;
  const run = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  expect(run.status, `${name} exited 0 (${run.signal ?? run.error?.message ?? 'no signal'}); it wrote ${tilde((run.stdout ?? '').slice(0, 1500))} and ${tilde((run.stderr ?? '').slice(-3000))}`).toBe(0);
  const answer = obj(JSON.parse(run.stdout) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} answered: ${shown(answer)}`).toBe(true);
  const replies = objs(answer['replies'], `${name}: replies`);
  expect(replies.length, `${name}: one reply per call`).toBe(calls.length);
  return replies;
}
export const runNoop = (bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] => runCalls(bin, out, calls, ['--backend', 'noop'], planted);
export function answered(reply: JsonObject, what: string): JsonObject {
  expect(reply['code'], `${what} was answered, not refused: ${shown(reply)}`).toBeUndefined();
  return reply;
}

export interface Linear { at: (x: number, y: number) => V3 }
function linearOf(out: string, reply: JsonObject, size: Size, what: string): Linear {
  const frame = objs(answered(reply, what)['frames'], `${what}: frames`)[0]!;
  expect(frame['linear'], `${what}: the linear target is written, named by a SHA-256: ${shown(frame)}`).toMatch(/^[0-9a-f]{64}$/);
  const file = readFileSync(join(out, `${String(frame['linear'])}.f32`));
  expect(createHash('sha256').update(file).digest('hex'), `${what}: the linear target's file hashes to its name`).toBe(frame['linear']);
  expect(file.length, `${what}: the linear target holds ${size[0]} × ${size[1]} RGBA f32 pixels`).toBe(size[0] * size[1] * 16);
  return { at: (x, y) => { const o = (y * size[0] + x) * 16; return [file.readFloatLE(o), file.readFloatLE(o + 4), file.readFloatLE(o + 8)]; } };
}
export const RENDERERS = ['raster', 'final'] as const;
export type Drawn = Record<(typeof RENDERERS)[number], Linear>;
export function drawInRasterAndFinal(bin: string, out: string, doc: JsonObject, size: Size, samples: number, planted?: Planted): Drawn {
  if (process.platform !== 'darwin') expect.fail(`BLOCKED: these pixels are drawn on macOS's Metal device, and this is ${process.platform}; this is not a pass`);
  const raster: JsonObject = {
    call: 'view3d', class: 'export', doc: writeJson(out, 'drawn', doc), look: LOOK, size, fps: 30, from: 0, frames: 1, capture: 'every', targets: ['linear'], receipt: true,
  };
  const final: JsonObject = { ...raster, export: { frames: 'path_traced', path: { samples } } };
  const verdicts = writeJson(out, 'verdicts', { hardware: 'yes', emulated: 'no' });
  const replies = runCalls(bin, out, [{ call: 'adapter' }, raster, final], ['--ray-verdicts', verdicts], planted);
  const granted = replies[0]!['granted'];
  if (!Array.isArray(granted) || !granted.includes('ray_query')) expect.fail(`BLOCKED: this Mac's adapter grants no ray queries (${shown(granted)}), so no final is traced here; this is not a pass`);
  return { raster: linearOf(out, replies[1]!, size, 'the raster frame'), final: linearOf(out, replies[2]!, size, 'the path-traced final') };
}

const STATUS: JsonObject = {
  pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464',
};
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
export const LOOK: JsonObject = {
  id: 'look-4008-plain', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #4008 acceptance look: no tone map, an exposure of scale 1.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3' }, roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone' }, themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
  status: STATUS, status_treatment: { core_min_px: 4, glyph: GLYPHS }, min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
  samples: { live: 1, export: 1, at_rest: 'none' }, filter: 'box', filter_px: 1, vary: ['pixel'], sequence: 'r2', motion_blur: 'none',
};

export const WRITER = 'agent:sess-4008';
export function sceneDoc(id: string, size: Size, items: Record<string, JsonObject>): JsonObject {
  const placed = Object.entries(items).map(([key, item], k): [string, JsonObject] => [key, { id: key, name: key, order: `a${String(k).padStart(3, '0')}`, layer: 'main', ...item }]);
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #4008 acceptance fixture.`, size, camera: 'cam', seed: 4008, transport: { span: '1s' },
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' }, layers: { main: { writer: WRITER, title: 'main', order: 'a0' } }, items: Object.fromEntries(placed),
  };
}
export function asWritten(doc: JsonObject): JsonObject {
  const { id: _id, layers: _layers, ...rest } = doc;
  const items = Object.entries(rest['items'] as JsonObject).map(([key, item]) => { const { layer: _layer, ...own } = item as JsonObject; return [key, own]; });
  return { ...rest, items: Object.fromEntries(items) as JsonObject };
}
export const CAMERA: JsonObject = { kind: 'camera@1', params: { projection: 'perspective', position: [0, 0, EYE_DISTANCE], target: [0, 0, 0], fov: FOV, near: 0.1, far: 100 } };
export const WHITE_FURNACE: JsonObject = {
  kind: 'sky@1', params: { top: [1, 1, 1, 1], low: [1, 1, 1, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0], environment: { from: 'sky', intensity: 1 } },
};
export const DARK_SKY: JsonObject = { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } };
export const sunPitched = (pitch: number): JsonObject => ({ kind: 'light.sun@1', params: { illuminance: 1, color: [1, 1, 1], shadow: false }, at: { rot: [pitch, 0, 0] } });
export const ball = (pos: V3, material: string): JsonObject => ({ kind: 'ball@1', params: { radius: 1, segments: 256 }, at: { pos }, material });

export type Kind = 'base' | 'dielectric' | 'conductor' | 'subsurface' | 'sheen' | 'flake';
export const slab = (kind: Kind, fields: JsonObject = {}): JsonObject => ({ kind, color: [1, 1, 1], ...fields });
export const stack = (fromTheBottomUp: JsonObject[]): JsonObject => ({ kind: 'material.slabs@1', params: { slabs: fromTheBottomUp } });
export const DIFFUSE = slab('base', { roughness: 0.5 });
export const SHEEN = slab('sheen', { roughness: 0.5 });
export const COAT = slab('dielectric', { ior: 1.5, roughness: 0.05 });
export const DIELECTRIC = slab('dielectric', { ior: 1.5, roughness: 0.5 });
