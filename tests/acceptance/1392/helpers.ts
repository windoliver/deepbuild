import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type Size = [number, number];

export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const AC = {
  1: 'AC1 #1392.ce9777d8',
  2: 'AC2 #1392.89db04b9',
  3: 'AC3 #1392.d0cdca26',
  4: 'AC4 #1392.1a212417',
  5: 'AC5 #1392.7940b8b0',
  6: 'AC6 #1392.bdafe733',
} as const;
export const TIMEOUT = 7_200_000;
export const HD: Size = [1920, 1080];
export const UHD: Size = [3840, 2160];
export const TILE: Size = [1024, 1024];

const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');
export const shown = (v: unknown, max = 900): string => tilde((JSON.stringify(v) ?? String(v)).slice(0, max));
export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object: ${shown(v)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is a list: ${shown(v)}`).toBe(true);
  return v as JsonValue[];
}
export function blocked(reason: string): never {
  expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}
export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], names: readonly string[], what: string): void {
  for (const name of names) expect(failures.some((f) => f.includes(name)), `${what} fails, naming ${name}; the failures were:\n  ${failures.join('\n  ')}`).toBe(true);
}

export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-1392-')); });
  afterEach(() => { rmSync(dir, { recursive: true, force: true }); });
  return () => dir;
}
export function folder(dir: string, name: string): string {
  const path = join(dir, name);
  mkdirSync(path, { recursive: true });
  return path;
}
export const filesIn = (dir: string): string[] => readdirSync(dir, { recursive: true }).map(String).sort();
function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
function buildEnv(): NodeJS.ProcessEnv {
  const kept = Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'));
  return {
    CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', DEEP_LEASE_WAIT: '60', ...Object.fromEntries(kept),
    ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
  };
}
let built = '';
function deepGpu(): string {
  if (built) return built;
  const target = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
  const args = ['cargo', 'build', '--locked', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu', '--features', 'test-seam'];
  const r = spawnSync(join(REPO, 'scripts', 'lease'), args, { cwd: REPO, encoding: 'utf8', maxBuffer: 2 ** 28, env: { ...buildEnv(), CARGO_TARGET_DIR: target } });
  const said = tilde(`${r.error?.message ?? ''}\n${r.stdout ?? ''}\n${r.stderr ?? ''}`).slice(-3000);
  if (r.status !== 0 && /no grant/i.test(said)) inconclusive(`deep-gpu was never built, for want of a build grant: ${said}`);
  expect(r.status, `deep-gpu builds with the test seam: ${said}`).toBe(0);
  built = join(target, 'debug', 'deep-gpu');
  return built;
}

export type Planted = 'final_untiled' | 'seed_from_tile_pixel' | 'loss_leaves_files_and_drops_frames';
export interface TestAdapter {
  name: string; type: string; vendor: number; device: number; driver: string; memory: number; features: string[]; ray_class: string;
  submission_limit_ms: number; ns_per_path: number;
}
export interface Seams { planted?: Planted; adapter?: TestAdapter }

function runGpu(inputs: string, out: string, call: JsonObject, seams: Seams = {}): JsonObject {
  const args = [
    'run', '--ray-verdicts', writeJson(inputs, 'verdicts', { hardware: 'yes', emulated: 'no' }),
    ...(seams.adapter ? ['--adapters', writeJson(inputs, 'adapters', { adapters: [{ ...seams.adapter }] })] : []),
    ...(seams.planted ? ['--planted', seams.planted] : []),
  ];
  const name = `deep-gpu ${tilde(args.join(' '))}`;
  const r = spawnSync(deepGpu(), args, { cwd: REPO, input: `${JSON.stringify({ out, calls: [call] })}\n`, encoding: 'utf8', maxBuffer: 2 ** 30, timeout: 6_000_000, killSignal: 'SIGKILL' });
  const said = `${name} exited ${r.status ?? r.signal ?? r.error?.message}; stdout: ${tilde((r.stdout ?? '').slice(0, 1500))}; stderr: ${tilde((r.stderr ?? '').slice(-2000))}`;
  if (/"code":"(?:no_device|missing_feature)"/.test(r.stdout ?? '')) blocked(`no GPU here that deep-gpu can open: ${said}`);
  expect(r.status, said).toBe(0);
  const answer = obj(JSON.parse(r.stdout) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} answered: ${shown(answer)}`).toBe(true);
  return obj(arr(answer['replies'], `${name}: replies`)[0], `${name}: its one reply`);
}

export interface Mac { chip: string; limitMs: JsonValue }
let mac: Mac | undefined;
export function macWithRays(): Mac {
  if (process.platform !== 'darwin') blocked(`a final traces rays on macOS's Metal device, and this is ${process.platform}`);
  if (mac) return mac;
  const dir = mkdtempSync(join(tmpdir(), 'deep-1392-mac-'));
  const reply = runGpu(dir, dir, { call: 'adapter' });
  rmSync(dir, { recursive: true, force: true });
  const granted = arr(reply['granted'], "the adapter reply's granted features");
  if (!granted.includes('ray_query')) blocked(`this Mac's GPU grants no ray queries (granted ${shown(granted)}), so no final can be traced here`);
  mac = { chip: String(obj(reply['adapter'], "the adapter reply's adapter")['name']), limitMs: reply['submission_limit_ms'] ?? null };
  return mac;
}

export interface FinalOptions extends Seams {
  size: Size; path: { samples: number; batch?: number }; from?: number; frames?: number; targets?: string[]; store?: string; loseAt?: number; timings?: boolean;
}
export interface Rendered { reply: JsonObject; out: string }
export function renderFinal(dir: string, o: FinalOptions): Rendered {
  macWithRays();
  const run = mkdtempSync(join(dir, 'run-')); const inputs = folder(run, 'in'); const out = folder(run, 'out');
  const call: JsonObject = {
    call: 'view3d', class: 'export', doc: writeJson(inputs, 'studio', studioDoc(o.size)), look: PLAIN_LOOK, size: o.size, fps: 30,
    from: o.from ?? 0, frames: o.frames ?? 1, capture: 'every', targets: o.targets ?? ['final'], receipt: true,
    export: { frames: 'path_traced', path: { ...o.path }, match: { iou: 0, exposure: 100 } },
    ...(o.store ? { store: o.store } : {}), ...(o.loseAt === undefined ? {} : { lose_device_at: o.loseAt }), ...(o.timings ? { timings: true } : {}),
  };
  return { reply: runGpu(inputs, out, call, o), out };
}

export function framesOf(reply: JsonObject, what: string): JsonObject[] {
  expect(reply['code'], `${what} completes, where the reply was ${shown(reply)}`).toBeUndefined();
  return arr(reply['frames'], `${what}: frames`).map((f, k) => obj(f, `${what}: frames[${k}]`));
}
export function finalOf(reply: JsonObject, what: string): JsonObject {
  framesOf(reply, what);
  return obj(obj(reply['receipt'], `${what}: the receipt`)['final'], `${what}: receipt.final`);
}
export function stoppedAt(reply: JsonObject): JsonObject[] {
  return typeof reply['code'] === 'string' && Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : [];
}

const PLAIN_LOOK: JsonObject = {
  id: 'look-1392-plain', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #1392 acceptance look: no tone map and no finish.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3' },
  roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone' },
  themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'none', exposure: 0, finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
  status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
  status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
  min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
  samples: { live: 1, export: 1, at_rest: 'none' }, filter: 'box', filter_px: 1, vary: ['pixel'], sequence: 'r2', motion_blur: 'none',
};

function studioDoc(size: Size): JsonObject {
  const part = (kind: string, params: JsonObject, pos: [number, number, number], material: string): JsonObject => ({ kind, params, at: { pos }, material });
  const paint = (params: JsonObject): JsonObject => ({ kind: 'material@1', params });
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [-0.3, 0.9, 2.4], target: [0, 0.2, 0], fov: 40, near: 0.05, far: 100 } },
    sky: { kind: 'sky@1', params: { top: [0.5, 0.6, 0.8, 1], low: [0.3, 0.25, 0.2, 1], ambient_top: [0.9, 1, 1.2], ambient_low: [0.3, 0.25, 0.2] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 2, color: [1, 1, 1], shadow: true }, at: { rot: [-50, 30, 0] } },
    grey: paint({ base_color: [0.5, 0.5, 0.5, 1], roughness: 0.6 }),
    red: paint({ base_color: [0.6, 0.08, 0.06, 1], roughness: 0.5 }),
    gold: paint({ base_color: [1, 0.78, 0.34, 1], metallic: 1, roughness: 0.25 }),
    glass: paint({ base_color: [1, 1, 1, 1], metallic: 0, roughness: 0, transmission: 1, ior: 1.5 }),
    stage: part('mark.box@1', { size: [40, 0.1, 40] }, [0, -0.05, 0], 'grey'),
    cube: part('mark.box@1', { size: [0.3, 0.3, 0.3] }, [0.05, 0.15, -0.45], 'red'),
    can: part('ball@1', { radius: 0.2, segments: 128 }, [0.35, 0.2, 0.1], 'gold'),
    bottle: part('ball@1', { radius: 0.25, segments: 128 }, [-0.35, 0.25, 0], 'glass'),
  };
  return {
    format: 1, id: 'studio', profile: 'scene', title: 'studio', description: 'studio: a #1392 acceptance fixture.', size, camera: 'cam', seed: 13_921_392,
    transport: { span: '10s' }, requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' },
    layers: { main: { writer: 'agent:sess-alpha', title: 'main', order: 'a0' } },
    channels: { pan: { target: 'items/cam/params/position/0', type: 'f32', keys: { a: { t: '0s', value: -0.3, interp: 'linear' }, b: { t: '10s', value: 0.3, interp: 'linear' } } } },
    items: Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${String(k).padStart(4, '0')}`, layer: 'main', ...item }])),
  };
}
