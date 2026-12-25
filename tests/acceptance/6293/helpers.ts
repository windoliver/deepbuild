import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V3 = [number, number, number];
export type Size = [number, number];

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const AC = { 1: 'AC1 #6293.a9a2e175', 2: 'AC2 #6293.13849431', 3: 'AC3 #6293.d7ff9e63' } as const;
export const TIMEOUT = 7_200_000;
export const LIMIT_EV = 0.33;
const WAIT_MINUTES = '60';

const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');
const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');
const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const shown = (v: unknown, max = 1500): string => { const s = tilde(JSON.stringify(v) ?? String(v)); return s.length > max ? `${s.slice(0, max)}…` : s; };
function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object: ${shown(v)}`).toBe(true);
  return v as JsonObject;
}
function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is a list: ${shown(v)}`).toBe(true);
  return v as JsonValue[];
}
function num(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a finite number: ${shown(v)}`).toBe(true);
  return v as number;
}
function blocked(reason: string): never {
  expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}

const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
function cleanEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('GIT_')) env[k] = v;
  return {
    ...env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    DEEP_LEASE_WAIT: process.env['DEEP_LEASE_WAIT'] ?? WAIT_MINUTES, ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}), ...extra,
  };
}
const TARGET = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
function leasedBuild(): string {
  const args = ['cargo', 'build', '--locked', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu', '--features', 'test-seam'];
  const r = spawnSync(join(REPO, 'scripts', 'lease'), args, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: cleanEnv({ CARGO_TARGET_DIR: TARGET }) });
  if (r.status === 0) return '';
  const said = tilde(`${r.error?.message ?? ''}\n${r.stdout ?? ''}\n${r.stderr ?? ''}`).split('\n').filter((l) => !/Blocking waiting|Compiling|Downloaded|Downloading/.test(l)).join('\n').slice(-4000);
  if (/no grant/i.test(said)) return `INCONCLUSIVE: the build never started: no build grant in its wait: ${said}; this is not a pass`;
  return `scripts/lease ${args.join(' ')} failed: ${said}`;
}
export function useGpu(): () => string {
  let dir = ''; let error = '';
  beforeAll(() => {
    if (process.platform !== 'darwin') return;
    dir = mkdtempSync(join(tmpdir(), 'deep-6293-bin-'));
    error = leasedBuild();
    if (error === '') copyFileSync(join(TARGET, 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    if (process.platform !== 'darwin') blocked(`live frames and finals draw on macOS's Metal device; this is ${process.platform}`);
    if (error.startsWith('INCONCLUSIVE:')) expect.fail(error);
    expect(error, 'deep-gpu builds with the test seam').toBe('');
    return join(dir, 'deep-gpu');
  };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-6293-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}
function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

export type Planted = 'final_light_1ev_bright' | 'path_cut_short';
function runGpu(bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
  const args = ['run', '--ray-verdicts', writeJson(out, 'verdicts', { hardware: 'yes', emulated: 'no' }), ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${tilde(args.join(' '))}`;
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 6_000_000, killSignal: 'SIGKILL', env: cleanEnv() });
  expect(r.error, `${name} ran: ${r.error?.message}`).toBeUndefined();
  expect(r.status, `${name} exited 0 (${r.signal ?? 'no signal'}); stdout: ${tilde((r.stdout ?? '').slice(0, 1500))}; stderr: ${tilde((r.stderr ?? '').slice(-3000))}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${name}: one output line per input line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} answered the run: ${shown(answer)}`).toBe(true);
  const replies = arr(answer['replies'], `${name}: replies`).map((x, i) => obj(x, `${name}: replies[${i}]`));
  expect(replies.length, `${name}: one reply per call`).toBe(calls.length);
  return replies;
}

export interface Shot { doc: JsonObject; size: Size; frame?: number }
export interface Traced extends Shot { bounces: number; wideLimits?: boolean }
const liveCall = (out: string, s: Shot): JsonObject => ({
  call: 'view3d', class: 'export', doc: writeJson(out, String(s.doc['id']), s.doc), look: LOOK, size: s.size, fps: 30, from: s.frame ?? 0, frames: 1, capture: 'every',
  targets: ['final', 'linear', 'ids'], receipt: true, volumes: true,
});
function finalCall(out: string, s: Traced, k: number): JsonObject {
  const store = join(out, `store-${k}`);
  mkdirSync(store);
  return { ...liveCall(out, s), store, export: { frames: 'path_traced', path: { samples: 256, bounces: s.bounces }, ...(s.wideLimits ? { match: { iou: 0, exposure: 1000 } } : {}) } };
}
export function draw(bin: string, out: string, shots: { live?: Shot[]; finals: Traced[] }, planted?: Planted): { live: JsonObject[]; finals: JsonObject[] } {
  mkdirSync(out, { recursive: true });
  const live = (shots.live ?? []).map((s) => liveCall(out, s)); const finals = shots.finals.map((s, k) => finalCall(out, s, k));
  const [adapter, ...rest] = runGpu(bin, out, [{ call: 'adapter' }, ...live, ...finals], planted);
  const granted = Array.isArray(adapter!['granted']) ? adapter!['granted'] : [];
  if (!granted.includes('ray_query')) blocked(`this Mac's adapter grants no ray queries (granted ${shown(granted)}), so no final can be traced here`);
  return { live: rest.slice(0, live.length), finals: rest.slice(live.length) };
}

function answered(reply: JsonObject, what: string): JsonObject {
  expect(reply['code'], `${what} was answered, not refused, failed or blocked: ${shown(reply)}`).toBeUndefined();
  expect(reply['error'], `${what} was answered without an error: ${shown(reply)}`).toBeUndefined();
  return reply;
}
export interface Match { frame: number; item: string; iou: number; ev: number }
function matchOf(v: JsonValue, what: string): Match {
  const m = obj(v, what);
  expect(typeof m['item'], `${what} names its item: ${shown(m)}`).toBe('string');
  return { frame: num(m['frame'], `${what}: frame`), item: m['item'] as string, iou: num(m['iou'], `${what}: iou`), ev: num(m['ev'], `${what}: ev`) };
}
export function passedMatches(reply: JsonObject, what: string): Match[] {
  const final = obj(obj(answered(reply, what)['receipt'], `${what}: the receipt`)['final'], `${what}: receipt.final`);
  const matches = arr(final['match'], `${what}: final.match`).map((m, i) => matchOf(m, `${what}: final.match[${i}]`));
  expect(matches.length, `${what}: final.match read the frame`).toBeGreaterThan(0);
  return matches;
}
export function refusedMatches(reply: JsonObject, what: string): Match[] {
  expect(reply['code'], `${what} is refused as failed: ${shown(reply)}`).toBe('failed');
  const issues = arr(reply['issues'], `${what}: issues`).map((x, i) => obj(x, `${what}: issues[${i}]`)).filter((x) => x['check'] === 'final.match');
  expect(issues.length, `${what} is refused by final.match: ${shown(reply)}`).toBeGreaterThan(0);
  return issues.map((x, i) => matchOf(x, `${what}: final.match issue ${i}`));
}

export function luminancesOf(out: string, reply: JsonObject, size: Size, what: string): number[] {
  const frames = arr(answered(reply, what)['frames'], `${what}: frames`);
  expect(frames.length, `${what}: one frame`).toBe(1);
  const hash = obj(frames[0], `${what}: frames[0]`)['linear'];
  expect(hash, `${what}'s linear target is written, named by a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  const file = readFileSync(join(out, `${String(hash)}.f32`));
  expect(sha256(file), `${what}'s linear target hashes to its name`).toBe(hash);
  expect(file.length, `${what}'s linear target holds ${size[0]} × ${size[1]} f32 RGBA pixels`).toBe(size[0] * size[1] * 16);
  return Array.from({ length: size[0] * size[1] }, (_, i) => 0.2126 * file.readFloatLE(i * 16) + 0.7152 * file.readFloatLE(i * 16 + 4) + 0.0722 * file.readFloatLE(i * 16 + 8));
}
export const meanLog2 = (luminances: number[]): number => luminances.reduce((sum, l) => sum + Math.log2(Math.max(l, 0) + 1e-3), 0) / luminances.length;

const STATUS: JsonObject = {
  pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464',
};
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
const LOOK: JsonObject = {
  id: 'look-1394-plain', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #1394 acceptance look: no tone map, an exposure of scale 1.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3' },
  roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone' },
  themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
  status: STATUS, status_treatment: { core_min_px: 4, glyph: GLYPHS }, min_distance: 0.1,
  attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
  samples: { live: 1, export: 1, at_rest: 'none' }, filter: 'box', filter_px: 1, vary: ['pixel'], sequence: 'r2', motion_blur: 'none',
};
export function sceneDoc(id: string, size: Size, items: Record<string, JsonObject>): JsonObject {
  const withIds: JsonObject = {};
  Object.entries(items).forEach(([key, item], k) => { withIds[key] = { id: key, name: key, order: `a${String(k).padStart(4, '0')}`, layer: 'main', ...item }; });
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #1394 acceptance fixture.`, size, camera: 'cam', seed: 1394, transport: { span: '10s' },
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' }, layers: { main: { writer: 'agent:sess-alpha', title: 'main', order: 'a0' } }, items: withIds,
  };
}
export const camera = (position: V3, target: V3, fov: number, far = 100): JsonObject => ({ kind: 'camera@1', params: { projection: 'perspective', position, target, fov, near: 0.05, far } });
export const box = (size: V3, pos: V3, material: string): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, material });
export const matte = (rho: number): JsonObject => ({ kind: 'material@1', params: { base_color: [rho, rho, rho, 1], metallic: 0, roughness: 1, specular_level: 0, diffuse_roughness: 0 } });
export const sun = (illuminance: number, elevation: number): JsonObject => ({ kind: 'light.sun@1', params: { illuminance, color: [1, 1, 1], shadow: true }, at: { rot: [-elevation, 0, 0] } });
export const blackSky = (range: number): JsonObject => ({
  kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0], froxels: { cells: [160, 90], slices: 64, range } },
});
export const volume = (params: JsonObject, pos: V3): JsonObject => ({ kind: 'volume@1', params, at: { pos } });
