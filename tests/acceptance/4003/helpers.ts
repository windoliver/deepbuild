import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
type JsonObject = { [key: string]: JsonValue };
type V3 = [number, number, number];
type Size = [number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..', '..');
export const AC = {
  1: 'AC1 #4003.3427bf56',
  2: 'AC2 #4003.e5b9ae9b',
  3: 'AC3 #4003.97bc53f0',
  4: 'AC4 #4003.6a4884e3',
} as const;
export const TIMEOUT = 7_200_000;
const WAIT_MINUTES = '60';

const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');
const sha256 = (bytes: Buffer | string): string => createHash('sha256').update(bytes).digest('hex');
const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const shown = (v: unknown, max = 600): string => { const s = JSON.stringify(v) ?? String(v); return s.length > max ? `${s.slice(0, max)}…` : s; };
function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object: ${tilde(shown(v))}`).toBe(true);
  return v as JsonObject;
}
function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is a list: ${tilde(shown(v))}`).toBe(true);
  return v as JsonValue[];
}
function digest(v: JsonValue | undefined, what: string): string {
  expect(v, `${what} is a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  return v as string;
}
function blocked(reason: string): never {
  expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 60).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], names: readonly string[], what: string): void {
  expect(failures.length, `${what} fails the check, but the check found nothing wrong`).toBeGreaterThan(0);
  for (const n of names) expect(failures.some((f) => f.includes(n)), `${what}: a failure names ${n}; the failures were:\n  ${failures.slice(0, 60).join('\n  ')}`).toBe(true);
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
const quiet = (text: string): string => text.split('\n').filter((l) => !/Blocking waiting|Compiling|Downloaded|Downloading/.test(l)).join('\n');
const TARGET = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
function leasedBuild(): string {
  const args = ['cargo', 'build', '--locked', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu', '--features', 'test-seam'];
  const r = spawnSync(join(REPO, 'scripts', 'lease'), args, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: cleanEnv({ CARGO_TARGET_DIR: TARGET }) });
  const said = tilde(quiet(`${r.error?.message ?? ''}\n${r.stdout ?? ''}\n${r.stderr ?? ''}`)).slice(-4000);
  if (r.status === 0) return '';
  if (/no grant/i.test(said)) return `INCONCLUSIVE: the build never started: no build grant within ${WAIT_MINUTES} minutes: ${said}; this is not a pass`;
  return `scripts/lease ${args.join(' ')} failed: ${said}`;
}
function useGpu(): () => string {
  let dir = ''; let error = '';
  beforeAll(() => {
    if (process.platform !== 'darwin') return;
    dir = mkdtempSync(join(tmpdir(), 'deep-4003-bin-'));
    error = leasedBuild();
    if (error === '') copyFileSync(join(TARGET, 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    if (process.platform !== 'darwin') blocked(`a final traces rays on macOS's Metal device; this is ${process.platform}`);
    if (error.startsWith('INCONCLUSIVE:')) expect.fail(error);
    expect(error, 'deep-gpu builds with the test seam').toBe('');
    return join(dir, 'deep-gpu');
  };
}
function sub(dir: string, name: string): string {
  const path = join(dir, name);
  mkdirSync(path, { recursive: true });
  return path;
}
function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

export type Planted = 'guided_weight_left_out' | 'tree_kept_from_previous_frame';
function runFinal(bin: string, out: string, call: JsonObject, planted?: Planted): JsonObject {
  const args = ['run', '--ray-verdicts', writeJson(out, 'verdicts', { hardware: 'yes', emulated: 'no' }), ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${tilde(args.join(' '))}`;
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls: [{ call: 'adapter' }, call] })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 6_000_000, killSignal: 'SIGKILL', env: cleanEnv() });
  expect(r.error, `${name} ran: ${r.error?.message}`).toBeUndefined();
  const stdout = r.stdout ?? '';
  expect(r.status, `${name} exited 0 (${r.signal ?? 'no signal'}); stdout: ${tilde(stdout.slice(0, 1500))}; stderr: ${tilde((r.stderr ?? '').slice(-3000))}`).toBe(0);
  const answer = obj(JSON.parse(stdout.trim()) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} answered the run: ${tilde(shown(answer))}`).toBe(true);
  const replies = arr(answer['replies'], `${name}: replies`);
  expect(replies.length, `${name}: one reply per call`).toBe(2);
  const granted = obj(replies[0], `${name}: the adapter`)['granted'];
  if (!Array.isArray(granted) || !granted.includes('ray_query')) blocked(`this Mac's adapter grants no ray queries (granted ${shown(granted)}), so no final can be traced here`);
  const reply = obj(replies[1], `${name}: the final`);
  expect(reply['code'], `${name}: the final was rendered, not refused, failed or blocked: ${tilde(shown(reply, 1500))}`).toBeUndefined();
  return reply;
}

export interface Scene { name: string; size: Size; bounces: number; doc: JsonObject; environment: boolean }
export interface Shot { samples: number; guided: boolean; frame: number; first?: number; planted?: Planted }
export interface Picture { hash: string; pixels: number; channel: (pixel: number, c: number) => number }
const TRAIN_SAMPLES = 16;
const LIT_ONLY_IN_THE_FINAL = { iou: 0.9, exposure: 20 };
function renderShot(bin: string, out: string, scene: Scene, shot: Shot): Picture {
  const first = shot.first ?? shot.frame; const frames = shot.frame - first + 1;
  const what = `frame ${shot.frame} of ${scene.name}, ${shot.samples} samples${shot.guided ? ', guided' : ''}${shot.planted ? `, under ${shot.planted}` : ''}`;
  const reply = runFinal(bin, out, {
    call: 'view3d', class: 'export', doc: writeJson(out, 'doc', scene.doc), look: look(), size: scene.size, fps: 30, from: first, frames,
    capture: 'every', targets: ['final', 'linear'], receipt: true,
    export: { frames: 'path_traced', path: { samples: shot.samples, bounces: scene.bounces, ...(shot.guided ? { guiding: { train_samples: TRAIN_SAMPLES } } : {}) }, match: { ...LIT_ONLY_IN_THE_FINAL } },
    ...(scene.environment ? { assets: { [WHITE_SKY.sha]: writeWhiteSky(out) } } : {}),
  }, shot.planted);
  const hashes = arr(obj(obj(reply['receipt'], `${what}: the receipt`)['final'], `${what}: receipt.final`)['frame_hashes'], `${what}: receipt.final.frame_hashes`);
  expect(hashes.length, `${what}: frame_hashes holds one entry a frame`).toBe(frames);
  const drawn = arr(reply['frames'], `${what}: frames`).filter(isObject).filter((f) => f['frame'] === shot.frame).at(-1);
  const linear = digest(drawn?.['linear'], `${what}: the linear target`); const file = readFileSync(join(out, `${linear}.f32`));
  expect(sha256(file), `${what}: the linear target's file hashes to its name`).toBe(linear);
  const pixels = scene.size[0] * scene.size[1];
  expect(file.length, `${what}: the linear target holds f32 RGBA pixels`).toBe(pixels * 16);
  return { hash: digest(hashes[frames - 1], `${what}: the canonical frame hash`), pixels, channel: (pixel, c) => file.readFloatLE(pixel * 16 + c * 4) };
}
export function useRenders(): (scene: Scene, shot: Shot) => Picture {
  const gpu = useGpu(); const kept = new Map<string, Picture>(); let dir = '';
  beforeAll(() => { dir = mkdtempSync(join(tmpdir(), 'deep-4003-')); });
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; kept.clear(); });
  return (scene, shot) => {
    const key = JSON.stringify([scene.name, scene.size, shot.samples, shot.guided, shot.first ?? shot.frame, shot.frame, shot.planted ?? null]);
    const picture = kept.get(key) ?? renderShot(gpu(), sub(dir, sha256(key)), scene, shot);
    kept.set(key, picture);
    return picture;
  };
}

const luminance = (p: Picture, pixel: number): number => 0.2126 * p.channel(pixel, 0) + 0.7152 * p.channel(pixel, 1) + 0.0722 * p.channel(pixel, 2);
export function disagreementWithReference(name: string, render: Picture, reference: Picture): string[] {
  const differences = Array.from({ length: render.pixels }, (_, k) => luminance(render, k) - luminance(reference, k));
  const mean = differences.reduce((sum, d) => sum + d, 0) / differences.length;
  const variance = differences.reduce((sum, d) => sum + (d - mean) ** 2, 0) / (differences.length - 1);
  const standardError = Math.sqrt(variance / differences.length);
  const lit = Array.from({ length: reference.pixels }, (_, k) => luminance(reference, k)).reduce((sum, l) => sum + l, 0) / reference.pixels;
  expect(lit, `the reference of ${name} holds light`).toBeGreaterThan(0);
  if (Math.abs(mean) <= 3 * standardError) return [];
  return [`${name} is ${mean > 0 ? 'brighter' : 'not as bright'}: its mean linear radiance is ${mean} off the reference's ${lit}, ${Math.abs(mean) / standardError} standard errors of ${standardError}`];
}
export function meanSquaredError(render: Picture, reference: Picture): number {
  let sum = 0;
  for (let k = 0; k < render.pixels; k++) for (let c = 0; c < 3; c++) sum += (render.channel(k, c) - reference.channel(k, c)) ** 2;
  return sum / (render.pixels * 3);
}

function look(): JsonObject {
  return {
    id: 'look-4003-plain', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #4003 acceptance look: no tone map, an exposure of scale 1.',
    palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3' },
    roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone' },
    themes: { light: {}, dark: {} },
    fonts: {
      body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
      mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    },
    tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
    status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
    status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
    min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
    samples: { live: 1, export: 1, at_rest: 'none' }, filter: 'box', filter_px: 1, vary: ['pixel'], sequence: 'r2', motion_blur: 'none',
  };
}
const box = (size: V3, pos: V3, mat: string): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, material: mat });
const matte = (albedo: number): JsonObject => ({ kind: 'material@1', params: { base_color: [albedo, albedo, albedo, 1], metallic: 0, roughness: 1, specular_level: 0, diffuse_roughness: 0 } });
const camera = (position: V3, target: V3, fov: number): JsonObject => ({ kind: 'camera@1', params: { projection: 'perspective', position, target, fov, near: 0.05, far: 100 } });
const sky = (extra: JsonObject): JsonObject => ({ kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0], ...extra } });
function sceneDoc(id: string, size: Size, items: Record<string, JsonObject>): JsonObject {
  const withIds: JsonObject = {};
  Object.entries(items).forEach(([key, item], k) => { withIds[key] = { id: key, name: key, order: `a${String(k).padStart(4, '0')}`, layer: 'main', ...item }; });
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #4003 acceptance fixture.`, size, camera: 'cam', seed: 4_003_400, transport: { span: '10s' },
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' },
    layers: { main: { writer: 'agent:sess-alpha', title: 'main', order: 'a0' } }, items: withIds,
  };
}

function radianceOneHdr(): Buffer {
  const [w, h] = [8, 4]; const body = Buffer.alloc(w * h * 4);
  for (let k = 0; k < w * h; k++) body.set([128, 128, 128, 129], k * 4);
  return Buffer.concat([Buffer.from(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${h} +X ${w}\n`, 'latin1'), body]);
}
const WHITE_SKY = { sha: sha256(radianceOneHdr()) };
function writeWhiteSky(out: string): string {
  const path = join(out, `${WHITE_SKY.sha}.hdr`);
  writeFileSync(path, radianceOneHdr());
  return path;
}
const FURNACE_SIZE: Size = [64, 64];
export const FURNACE: Scene = {
  name: 'the white furnace', size: FURNACE_SIZE, bounces: 8, environment: true,
  doc: sceneDoc('furnace', FURNACE_SIZE, {
    cam: camera([0, 1.2, 1.8], [0, 0.25, 0], 45), sky: sky({ environment: { from: WHITE_SKY.sha, intensity: 1 } }), white: matte(1),
    ball: { kind: 'ball@1', params: { radius: 0.25, segments: 256 }, at: { pos: [-0.4, 0.27, 0.1] }, material: 'white' },
    corner_floor: box([1.4, 0.02, 1], [0, 0.01, 0], 'white'), corner_wall: box([1.4, 0.7, 0.02], [0, 0.36, -0.49], 'white'),
  }),
};

const doorwayDoc = (size: Size): JsonObject => sceneDoc('doorway', size, {
  cam: camera([0.5, 1.6, -1.1], [3.2, 0.7, 0.9], 60), sky: sky({}), plaster: matte(0.2), soot: matte(0), chalk: matte(0.8),
  floor: box([4.1, 0.1, 3.2], [2.05, -0.05, 0], 'plaster'), ceiling: box([4.1, 0.1, 3.2], [2.05, 2.45, 0], 'plaster'), back: box([0.1, 2.6, 3.2], [4.05, 1.2, 0], 'plaster'),
  left: box([4.1, 2.6, 0.1], [2.05, 1.2, -1.55], 'plaster'), right: box([4.1, 2.6, 0.1], [2.05, 1.2, 1.55], 'plaster'),
  jamb_left: box([0.2, 2.6, 1.3], [-0.1, 1.2, -1.05], 'soot'), jamb_right: box([0.2, 2.6, 1.3], [-0.1, 1.2, 1.05], 'soot'),
  lintel: box([0.2, 0.5, 0.8], [-0.1, 2.25, 0], 'soot'), sill: box([0.2, 0.1, 0.8], [-0.1, -0.05, 0], 'soot'),
  hall_wall: box([0.1, 6, 8], [-3.05, 2, 0], 'chalk'),
  lamp: { kind: 'light.point@1', params: { power: 8000, color: [1, 1, 1], radius: 0, range: 40, shadow: true }, at: { pos: [-0.3, 3.6, 0] } },
});
const doorway = (size: Size): Scene => ({ name: 'the doorway room', size, bounces: 4, environment: false, doc: doorwayDoc(size) });
export const DOORWAY = doorway([256, 256]);
export const SMALL_DOORWAY = doorway([64, 64]);
