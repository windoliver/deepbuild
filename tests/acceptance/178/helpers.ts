import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V3 = [number, number, number];
export type Size = [number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = resolve(HERE, '..', '..', '..');
export const AC = {
  1: 'AC1 #178.77c585cd',
  2: 'AC2 #178.9308b47c',
  3: 'AC3 #178.a43a1f98',
  4: 'AC4 #178.15a8356d',
  5: 'AC5 #178.47a59047',
  6: 'AC6 #178.48f80a37',
  7: 'AC7 #178.5105e83c',
  8: 'AC8 #178.1d1a2450',
  9: 'AC9 #178.4bb2de0c',
  10: 'AC10 #178.f82e122d',
  11: 'AC11 #178.0900a9fa',
  12: 'AC12 #178.5a95323f',
  13: 'AC13 #178.b0d849ef',
  14: 'AC14 #178.6350e422',
  15: 'AC15 #178.1c504593',
  16: 'AC16 #178.3e556c0a',
  17: 'AC17 #178.18e2a6b6',
  18: 'AC18 #178.554f517f',
  19: 'AC19 #178.daebae67',
  20: 'AC20 #178.027ba4ac',
} as const;
export const TIMEOUT = 7_200_000;
const WAIT_MINUTES = '60';

export const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');
export const sha256 = (bytes: Buffer | string): string => createHash('sha256').update(bytes).digest('hex');
export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const shown = (v: unknown, max = 600): string => { const s = JSON.stringify(v) ?? String(v); return s.length > max ? `${s.slice(0, max)}…` : s; };
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object: ${tilde(shown(v))}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is a list: ${tilde(shown(v))}`).toBe(true);
  return v as JsonValue[];
}
export function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string: ${tilde(shown(v))}`).toBe('string');
  return v as string;
}
export function num(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a finite number: ${tilde(shown(v))}`).toBe(true);
  return v as number;
}
export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function blocked(reason: string): never {
  expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}
export function requireMetal(): void {
  if (process.platform !== 'darwin') blocked(`a final traces rays on macOS's Metal device; this is ${process.platform}`);
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 60).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], names: readonly string[], what: string): void {
  expect(failures.length, `${what} fails the check, but the check found nothing wrong`).toBeGreaterThan(0);
  for (const n of names) expect(failures.some((f) => f.includes(n)), `${what}: a failure names ${n}; the failures were:\n  ${failures.slice(0, 60).join('\n  ')}`).toBe(true);
}
export const fmt = (x: number): string => String(Number(x.toPrecision(5)));

const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
export function cleanEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('GIT_')) env[k] = v;
  return {
    ...env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    DEEP_LEASE_WAIT: process.env['DEEP_LEASE_WAIT'] ?? WAIT_MINUTES, ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}), ...extra,
  };
}
const quiet = (text: string): string => text.split('\n').filter((l) => !/Blocking waiting|Compiling|Downloaded|Downloading/.test(l)).join('\n');
const TARGET = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
function leasedBuild(release: boolean): string {
  const args = ['cargo', 'build', '--locked', ...(release ? ['--release'] : []), '-p', 'deep-gpu-layer', '--bin', 'deep-gpu', '--features', 'test-seam'];
  const r = spawnSync(join(REPO, 'scripts', 'lease'), args, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: cleanEnv({ CARGO_TARGET_DIR: TARGET }) });
  const said = tilde(quiet(`${r.error?.message ?? ''}\n${r.stdout ?? ''}\n${r.stderr ?? ''}`)).slice(-4000);
  if (r.status === 0) return '';
  if (/no grant/i.test(said)) return `INCONCLUSIVE: the build never started: no build grant within ${WAIT_MINUTES} minutes: ${said}; this is not a pass`;
  return `scripts/lease ${args.join(' ')} failed: ${said}`;
}
export function useGpu(o: { release?: boolean } = {}): () => string {
  let dir = ''; let error = '';
  beforeAll(() => {
    if (process.platform !== 'darwin') return;
    dir = mkdtempSync(join(tmpdir(), 'deep-178-bin-'));
    error = leasedBuild(o.release === true);
    if (error === '') copyFileSync(join(TARGET, o.release ? 'release' : 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    requireMetal();
    if (error.startsWith('INCONCLUSIVE:')) expect.fail(error);
    expect(error, 'deep-gpu builds with the test seam').toBe('');
    return join(dir, 'deep-gpu');
  };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-178-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}
export function sub(dir: string, name: string): string {
  const path = join(dir, name);
  mkdirSync(path, { recursive: true });
  return path;
}
export const filesIn = (dir: string): string[] => (existsSync(dir) ? readdirSync(dir, { recursive: true }).map(String) : []);

export function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}
export function writeAsset(dir: string, bytes: Buffer, ext = ''): { sha: string; path: string } {
  const sha = sha256(bytes); const path = join(dir, `${sha}${ext}`);
  writeFileSync(path, bytes);
  return { sha, path };
}

export type Planted =
  | 'path_cut_short' | 'roulette_without_reweight' | 'seed_from_render_order' | 'batch_partials_summed' | 'final_camera_off_2deg'
  | 'final_light_1ev_bright' | 'nan_in_frame_12' | 'final_falls_back_to_raster' | 'default_lobe_for_light_response'
  | 'specular_without_ms_compensation' | 'thin_film_outside_refraction' | 'one_ior_for_every_channel' | 'denoiser_reads_previous_frame'
  | 'denoise_multiplies_albedo_again' | 'final_key_omits_denoise' | 'receivers_on_light_samples_only' | 'denoise_albedo_one_at_delta_hit'
  | 'sampler_hash_per_sample' | 'specular_pdf_without_jacobian' | 'fiber_draws_uniform_sphere';
export interface TestAdapter { name: string; type: string; vendor: number; device: number; driver: string; memory: number; features: string[]; ray_class?: string }
export interface RunOptions { planted?: Planted; adapters?: TestAdapter[] }
const HARDWARE_YES = { hardware: 'yes', emulated: 'no' };

export interface Run { replies: JsonObject[]; seconds: number; footprint: number | null }
export function runGpuTimed(bin: string, out: string, calls: JsonObject[], o: RunOptions & { measure?: boolean } = {}): Run {
  const args = [
    'run', '--ray-verdicts', writeJson(out, 'verdicts', HARDWARE_YES),
    ...(o.adapters ? ['--adapters', writeJson(out, `adapters-${sha256(JSON.stringify(o.adapters)).slice(0, 12)}`, { adapters: o.adapters as unknown as JsonValue })] : []),
    ...(o.planted ? ['--planted', o.planted] : []),
  ];
  const name = `deep-gpu ${tilde(args.join(' '))}`;
  const [command, argv] = o.measure ? ['/usr/bin/time', ['-l', bin, ...args]] : [bin, args];
  const start = process.hrtime.bigint();
  const r = spawnSync(command, argv, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 * 1024, timeout: 6_000_000, killSignal: 'SIGKILL', env: cleanEnv() });
  const seconds = Number(process.hrtime.bigint() - start) / 1e9;
  expect(r.error, `${name} ran: ${r.error?.message}`).toBeUndefined();
  const stdout = r.stdout ?? '';
  expect(r.status, `${name} exited 0 (${r.signal ?? 'no signal'}); stdout: ${tilde(stdout.slice(0, 1500))}; stderr: ${tilde((r.stderr ?? '').slice(-3000))}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${name}: one output line per input line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} answered the run: ${tilde(shown(answer))}`).toBe(true);
  const replies = arr(answer['replies'], `${name}: replies`).map((x, i) => obj(x, `${name}: replies[${i}]`));
  expect(replies.length, `${name}: one reply per call`).toBe(calls.length);
  const footprint = /^\s*(\d+)\s+peak memory footprint/m.exec(r.stderr ?? '');
  return { replies, seconds, footprint: footprint ? Number(footprint[1]) : null };
}
export const runGpu = (bin: string, out: string, calls: JsonObject[], o: RunOptions = {}): JsonObject[] => runGpuTimed(bin, out, calls, o).replies;

export function runFinals(bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
  const [adapter, ...rest] = runGpu(bin, out, [{ call: 'adapter' }, ...calls], planted ? { planted } : {});
  const granted = Array.isArray(adapter!['granted']) ? adapter!['granted'] : [];
  if (!granted.includes('ray_query')) blocked(`this Mac's adapter grants no ray queries (granted ${shown(granted)}), so no final can be traced here`);
  return rest;
}

export interface PathFields { samples: number; denoise?: 'none' | 'oidn'; bounces?: number; roulette_after?: number; batch?: number }
export interface FinalOptions {
  path: PathFields; size: Size; fps?: number; from?: number; frames?: number; capture?: 'every' | number[]; targets?: string[];
  store?: string; assets?: Record<string, string>; match?: { iou: number; exposure: number }; oracle?: { still: string; frame: number };
}
export function finalCall(doc: string, o: FinalOptions): JsonObject {
  return {
    call: 'view3d', class: 'export', doc, look: look(), size: o.size, fps: o.fps ?? 30, from: o.from ?? 0, frames: o.frames ?? 1,
    capture: o.capture ?? 'every', targets: o.targets ?? ['final', 'linear', 'ids'], receipt: true,
    export: { frames: 'path_traced', path: { ...o.path } as JsonObject, ...(o.match ? { match: { ...o.match } } : {}) },
    ...(o.store ? { store: o.store } : {}), ...(o.assets ? { assets: { ...o.assets } } : {}), ...(o.oracle ? { oracle: { ...o.oracle } } : {}),
  };
}
export function realtimeCall(doc: string, o: { size: Size; fps?: number; from?: number; frames?: number; targets?: string[]; assets?: Record<string, string> }): JsonObject {
  return {
    call: 'view3d', class: 'export', doc, look: look(), size: o.size, fps: o.fps ?? 30, from: o.from ?? 0, frames: o.frames ?? 1, capture: 'every',
    targets: o.targets ?? ['final', 'linear', 'ids'], receipt: true, ...(o.assets ? { assets: { ...o.assets } } : {}),
  };
}

export function framesOf(reply: JsonObject, what: string): JsonObject[] {
  expect(reply['code'], `${what} was rendered, not refused, failed or blocked: ${tilde(shown(reply, 1500))}`).toBeUndefined();
  return arr(reply['frames'], `${what}: frames`).map((f, i) => obj(f, `${what}: frames[${i}]`));
}
export function frameAt(frames: JsonObject[], n: number, what: string): JsonObject {
  const f = frames.filter((x) => x['frame'] === n).at(-1);
  expect(f, `${what}: frame ${n} is in the reply`).toBeDefined();
  return f!;
}
export interface FinalReceipt { frameHashes: string[]; samples: number; denoise: JsonValue; match: JsonObject[]; raw: JsonObject }
export function finalOf(reply: JsonObject, what: string): FinalReceipt {
  framesOf(reply, what);
  const f = obj(obj(reply['receipt'], `${what}: the receipt`)['final'], `${what}: receipt.final`);
  return {
    frameHashes: arr(f['frame_hashes'], `${what}: final.frame_hashes`).map((h, i) => str(h, `${what}: final.frame_hashes[${i}]`)),
    samples: num(f['samples'], `${what}: final.samples`),
    denoise: f['denoise'] ?? null,
    match: arr(f['match'], `${what}: final.match`).map((m, i) => obj(m, `${what}: final.match[${i}]`)),
    raw: f,
  };
}
export const tracedOf = (r: FinalReceipt, what: string): number[] => arr(r.raw['traced'], `${what}: final.traced`).map((h, i) => num(h, `${what}: final.traced[${i}]`));
export const keysOf = (r: FinalReceipt, what: string): string[] => arr(r.raw['keys'], `${what}: final.keys`).map((h, i) => str(h, `${what}: final.keys[${i}]`));
export function hashesByFrame(r: FinalReceipt, from: number): Map<number, string> {
  return new Map(r.frameHashes.map((h, i) => [from + i, h]));
}
export function issuesOf(reply: JsonObject, code: string, what: string): JsonObject[] {
  expect(reply['code'], `${what} answers ${code}: ${tilde(shown(reply, 1500))}`).toBe(code);
  return arr(reply['issues'], `${what}: issues`).map((x, i) => obj(x, `${what}: issues[${i}]`));
}

function readNamed(out: string, hash: JsonValue | undefined, ext: string, what: string): Buffer {
  expect(hash, `${what} is written, named by a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  const file = readFileSync(join(out, `${String(hash)}.${ext}`));
  expect(sha256(file), `${what}'s file hashes to its name`).toBe(hash);
  return file;
}
export interface Rgb32 { width: number; height: number; at: (x: number, y: number, c: number) => number; bytes: Buffer }
export function linearOf(out: string, frame: JsonObject, size: Size, what: string): Rgb32 {
  const file = readNamed(out, frame['linear'], 'f32', `${what}: the linear target`);
  expect(file.length, `${what}: the linear target holds ${size[0]} × ${size[1]} f32 RGBA pixels`).toBe(size[0] * size[1] * 16);
  return { width: size[0], height: size[1], at: (x, y, c) => file.readFloatLE((y * size[0] + x) * 16 + c * 4), bytes: file };
}
export function finalPng(out: string, frame: JsonObject, what: string): Buffer {
  return readNamed(out, frame['final'], 'png', `${what}: the final target`);
}
export interface Image { width: number; height: number; rgba: Uint8Array }
export function decodePng(png: Buffer): Image {
  expect(png.subarray(1, 4).toString('latin1'), 'a PNG').toBe('PNG');
  let pos = 8; let width = 0; let height = 0; let color = 0; const idat: Buffer[] = [];
  while (pos < png.length) {
    const len = png.readUInt32BE(pos); const type = png.subarray(pos + 4, pos + 8).toString('latin1'); const body = png.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); color = body[9]!; expect(body[8], 'an 8-bit PNG').toBe(8); expect(body[12], 'a PNG without interlace').toBe(0); }
    if (type === 'IDAT') idat.push(body);
    pos += 12 + len;
  }
  const channels = color === 6 ? 4 : color === 2 ? 3 : color === 0 ? 1 : 0;
  expect(channels, `a grey, RGB or RGBA PNG (color type ${color})`).toBeGreaterThan(0);
  const raw = inflateSync(Buffer.concat(idat)); const stride = width * channels;
  const rows = new Uint8Array(width * height * channels); const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    for (let i = 0; i < stride; i++) {
      const x = raw[y * (stride + 1) + 1 + i]!;
      const a = i >= channels ? rows[y * stride + i - channels]! : 0; const b = y > 0 ? rows[(y - 1) * stride + i]! : 0;
      const c = i >= channels && y > 0 ? rows[(y - 1) * stride + i - channels]! : 0;
      const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
      const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      rows[y * stride + i] = (x + [0, a, b, (a + b) >> 1, paeth][filter]!) & 255;
    }
  }
  for (let k = 0; k < width * height; k++) for (let c = 0; c < 4; c++) rgba[k * 4 + c] = c === 3 && channels < 4 ? 255 : rows[k * channels + (channels === 1 ? 0 : Math.min(c, channels - 1))]!;
  return { width, height, rgba };
}
export type Ids = (x: number, y: number) => string | null;
export function idsOf(out: string, frame: JsonObject, what: string): Ids {
  const image = decodePng(readNamed(out, frame['ids'], 'png', `${what}: the object-ID pass`));
  const picks = obj(frame['picks'], `${what}: picks`);
  return (x, y) => {
    if (x < 0 || y < 0 || x >= image.width || y >= image.height) return null;
    const o = (y * image.width + x) * 4;
    const pick = (image.rgba[o]! + image.rgba[o + 1]! * 256 + image.rgba[o + 2]! * 65_536 + image.rgba[o + 3]! * 16_777_216) >>> 0;
    if (pick === 0) return null;
    const id = picks[String(pick)];
    return typeof id === 'string' ? id : `unknown:${pick}`;
  };
}
export function inside(ids: Ids, x: number, y: number, id: string, r: number): boolean {
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (ids(x + dx, y + dy) !== id) return false;
  return true;
}
export function pixelsOf(ids: Ids, size: Size, id: string, r: number): [number, number][] {
  const out: [number, number][] = [];
  for (let y = 0; y < size[1]; y++) for (let x = 0; x < size[0]; x++) if (inside(ids, x, y, id, r)) out.push([x, y]);
  return out;
}
export const luminance = (img: Rgb32, x: number, y: number): number => 0.2126 * img.at(x, y, 0) + 0.7152 * img.at(x, y, 1) + 0.0722 * img.at(x, y, 2);

const STATUS: JsonObject = {
  pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464',
};
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
export function look(): JsonObject {
  return {
    id: 'look-178-plain', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #178 acceptance look: no tone map, an exposure of scale 1.',
    palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3' },
    roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone' },
    themes: { light: {}, dark: {} },
    fonts: {
      body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
      mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    },
    tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
    status: { ...STATUS }, status_treatment: { core_min_px: 4, glyph: { ...GLYPHS } }, min_distance: 0.1,
    attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
    samples: { live: 1, export: 1, at_rest: 'none' }, filter: 'box', filter_px: 1, vary: ['pixel'], sequence: 'r2', motion_blur: 'none',
  };
}

export function uniformHdr(dir: string): { sha: string; path: string } {
  const [w, h] = [8, 4];
  const head = Buffer.from(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${h} +X ${w}\n`, 'latin1');
  const body = Buffer.alloc(w * h * 4);
  for (let k = 0; k < w * h; k++) body.set([128, 128, 128, 129], k * 4);
  return writeAsset(dir, Buffer.concat([head, body]), '.hdr');
}

const WRITER = 'agent:sess-alpha';
export function sceneDoc(id: string, size: Size, items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  const withIds: JsonObject = {};
  Object.entries(items).forEach(([key, item], k) => { withIds[key] = { id: key, name: key, order: `a${String(k).padStart(4, '0')}`, layer: 'main', ...item }; });
  const operators = Object.values(items).some((i) => i['kind'] === 'gpu.material@1');
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #178 acceptance fixture.`, size, camera: 'cam', seed: 178_178_178, transport: { span: '10s' },
    requires: { modules: operators ? { scene3d: '^1', effects: '^1' } : { scene3d: '^1' } }, budget: { class: 'showpiece' },
    layers: { main: { writer: WRITER, title: 'main', order: 'a0' } }, ...extra, items: withIds,
  };
}
export const box = (size: V3, pos: V3, mat: string): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, material: mat });
export const ball = (radius: number, pos: V3, mat: string): JsonObject => ({ kind: 'ball@1', params: { radius, segments: 256 }, at: { pos }, material: mat });
export const material = (params: JsonObject): JsonObject => ({ kind: 'material@1', params });
export const matte = (rgb: V3): JsonObject => material({ base_color: [...rgb, 1], metallic: 0, roughness: 1, specular_level: 0, diffuse_roughness: 0 });
export const emitter = (radiance: number): JsonObject => material({ base_color: [0, 0, 0, 1], specular_level: 0, emission: [1, 1, 1, 1], emission_strength: radiance });
export const perspective = (position: V3, target: V3, fov: number): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'perspective', position, target, fov, near: 0.05, far: 100 } });
export const ortho = (position: V3, target: V3, width: number): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'orthographic', position, target, view_width: width, near: 0.05, far: 100 } });
export const envSky = (sha: string): JsonObject =>
  ({ kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0], environment: { from: sha, intensity: 1 } } });
export const DARK_SKY: JsonObject = { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } };
export function channel(path: string, keys: [number, number][]): JsonObject {
  const k: JsonObject = {};
  keys.forEach(([t, value], i) => { k[`k${i}`] = { t: `${t}s`, value, interp: 'linear' }; });
  return { target: path, type: 'f32', keys: k };
}

export interface Pinhole { position: V3; target: V3; fov: number; size: Size }
const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot3 = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit3 = (a: V3): V3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
export function pinholeBasis(cam: Pinhole): { f: V3; r: V3; u: V3; focal: number } {
  const f = unit3(sub3(cam.target, cam.position)); const r = unit3(cross3(f, [0, 1, 0]));
  return { f, r, u: cross3(r, f), focal: Math.max(...cam.size) / 2 / Math.tan((cam.fov * Math.PI) / 360) };
}
export function project(cam: Pinhole, p: V3): [number, number] {
  const { f, r, u, focal } = pinholeBasis(cam);
  const d = sub3(p, cam.position); const z = dot3(d, f);
  return [cam.size[0] / 2 + (focal * dot3(d, r)) / z, cam.size[1] / 2 - (focal * dot3(d, u)) / z];
}

export interface Judged { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE'; said: string }
export interface Reading { what: string; value: number; limit: number; unit: string; machine: { status: string; reason?: string }; idleCores: number | null; loadBound: boolean }
export function judgeReading(r: Reading): Judged {
  const said = `${r.what}: ${fmt(r.value)} ${r.unit} against ${fmt(r.limit)} ${r.unit}`;
  if (r.machine.status !== 'PASS') return { status: 'INCONCLUSIVE', said: `${said}, off the reference Mac or its conditions (${r.machine.reason ?? r.machine.status})` };
  if (r.value <= r.limit) return { status: 'PASS', said };
  if (r.loadBound && (r.idleCores === null || r.idleCores < 1000)) return { status: 'INCONCLUSIVE', said: `${said}, over the limit while the machine was loaded (${r.idleCores === null ? 'idle cores unread' : `${r.idleCores / 1000} cores idle`})` };
  return { status: 'FAIL', said };
}

export function materialOf(doc: JsonObject, id: string | null): string {
  if (id === null) return 'the environment';
  const item = (doc['items'] as JsonObject)[id];
  return isObject(item) && typeof item['material'] === 'string' ? `${id} (material ${item['material']})` : id;
}
export function furnaceFailures(img: Rgb32, ids: Ids, doc: JsonObject): string[] {
  const off = new Map<string, { count: number; worst: number; at: string }>();
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) for (let c = 0; c < 3; c++) {
    const v = img.at(x, y, c);
    if (Math.abs(v - 1) <= 0.01) continue;
    const key = materialOf(doc, ids(x, y)); const seen = off.get(key) ?? { count: 0, worst: 1, at: '' };
    seen.count += 1;
    if (!(Math.abs(seen.worst - 1) >= Math.abs(v - 1))) { seen.worst = v; seen.at = `(${x}, ${y}) ${'rgb'[c]}`; }
    off.set(key, seen);
  }
  return [...off].map(([key, s]) => `${key}: ${s.count} pixel channels are off 1 by more than 1%, the worst ${fmt(s.worst)} at ${s.at}`);
}
export function meanOver(img: Rgb32, pixels: [number, number][], c: number): number {
  return pixels.reduce((sum, [x, y]) => sum + img.at(x, y, c), 0) / pixels.length;
}
export function windowMean(img: Rgb32, at: [number, number], r: number): number {
  let sum = 0; let n = 0;
  const [cx, cy] = [Math.floor(at[0]), Math.floor(at[1])];
  for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) { sum += luminance(img, x, y); n++; }
  return sum / n;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (bytes: Buffer): number => { let c = 0xffffffff; for (const b of bytes) c = CRC_TABLE[(c ^ b) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type: string, body: Buffer): Buffer {
  const head = Buffer.alloc(4); head.writeUInt32BE(body.length);
  const tail = Buffer.alloc(4); const typed = Buffer.concat([Buffer.from(type, 'latin1'), body]); tail.writeUInt32BE(crc32(typed));
  return Buffer.concat([head, typed, tail]);
}
export function encodePng(image: Image): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(image.width, 0); ihdr.writeUInt32BE(image.height, 4); ihdr.set([8, 6, 0, 0, 0], 8);
  const raw = Buffer.alloc(image.height * (image.width * 4 + 1));
  for (let y = 0; y < image.height; y++) raw.set(image.rgba.subarray(y * image.width * 4, (y + 1) * image.width * 4), y * (image.width * 4 + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const toLinear = (v: number): number => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const toSrgb = (l: number): number => Math.round(255 * Math.min(1, l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055));
export function darkened(image: Image, ev: number): Image {
  const rgba = new Uint8Array(image.rgba.length);
  for (let k = 0; k < rgba.length; k++) rgba[k] = k % 4 === 3 ? image.rgba[k]! : toSrgb(toLinear(image.rgba[k]!) * 2 ** -ev);
  return { width: image.width, height: image.height, rgba };
}

export interface TimedFinal { reply: JsonObject; seconds: number; footprint: number | null }
export function timedFinal(bin: string, out: string, call: JsonObject): TimedFinal {
  const run = runGpuTimed(bin, out, [{ call: 'adapter' }, call], { measure: true });
  const granted = Array.isArray(run.replies[0]!['granted']) ? run.replies[0]!['granted'] : [];
  if (!granted.includes('ray_query')) blocked(`this Mac's adapter grants no ray queries (granted ${shown(granted)}), so no final can be traced here`);
  return { reply: run.replies[1]!, seconds: run.seconds, footprint: run.footprint };
}
export function expectJudged(readings: Judged[]): void {
  const said = readings.map((r) => `${r.status} ${r.said}`).join('\n  ');
  console.log(`budget readings:\n  ${said}`);
  const failed = readings.filter((r) => r.status === 'FAIL');
  if (failed.length) expect.fail(`over budget on a quiet reference Mac:\n  ${failed.map((r) => r.said).join('\n  ')}`);
  const open = readings.filter((r) => r.status === 'INCONCLUSIVE');
  if (open.length) inconclusive(open.map((r) => r.said).join('; '));
}

export interface SamplerAsk { seed: number; frame: number; pixels: [number, number][]; samples: number; groups: number }
export type SamplerValue = (pixel: number, sample: number, group: number, dim: 0 | 1) => number;
export function runSampler(bin: string, out: string, ask: SamplerAsk, planted?: Planted): SamplerValue {
  const [reply] = runGpu(bin, out, [{ call: 'final_sampler', ...ask, pixels: ask.pixels }], planted ? { planted } : {});
  expect(reply!['code'], `final_sampler answered: ${tilde(shown(reply))}`).toBeUndefined();
  const file = readNamed(out, reply!['values'], 'u32', 'final_sampler: the values');
  expect(file.length, 'final_sampler: one u32 a pixel, sample, group and dimension').toBe(ask.pixels.length * ask.samples * ask.groups * 2 * 4);
  return (pixel, sample, group, dim) => file.readUInt32LE((((pixel * ask.samples + sample) * ask.groups + group) * 2 + dim) * 4);
}
