import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';
import type { V3 } from './reference.ts';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = resolve(HERE, '..', '..', '..');
export const AC = {
  1: 'AC1 #476.483ebe48',
  2: 'AC2 #476.f8728bd0',
  3: 'AC3 #476.2bd1e745',
  4: 'AC4 #476.84b9e3f9',
  5: 'AC5 #476.7f015b78',
  6: 'AC6 #476.2a7b3960',
} as const;
export const TIMEOUT = 7_200_000;
const WAIT_MINUTES = '60';

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object: ${shown(v)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array: ${shown(v)}`).toBe(true);
  return v as JsonValue[];
}
export function num(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a finite number: ${shown(v)}`).toBe(true);
  return v as number;
}
export function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string: ${shown(v)}`).toBe('string');
  return v as string;
}
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
export const shown = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 1500) ?? 'undefined';
export const fmt = (x: number): string => String(Number(x.toPrecision(4)));
export const pct = (got: number, want: number): string => `${fmt((100 * (got - want)) / want)}%`;

const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');
export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${tilde(reason)}; this is not a pass`);
}
export function blocked(reason: string): never {
  expect.fail(`BLOCKED: ${tilde(reason)}; this is not a pass`);
}
export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`rays draw on macOS's Metal device; this is ${process.platform}`);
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

export type CompiledOut = 'without-edge-filter' | 'without-indirect-history';
function leasedBuild(target: string, without?: CompiledOut): string {
  const features = ['test-seam', ...(without ? [without] : [])].join(',');
  const args = ['cargo', 'build', '--locked', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu', '--features', features];
  const r = spawnSync(join(REPO, 'scripts', 'lease'), args, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: cleanEnv({ CARGO_TARGET_DIR: target }) });
  const said = tilde(quiet(`${r.error?.message ?? ''}\n${r.stdout ?? ''}\n${r.stderr ?? ''}`)).slice(-4000);
  if (/no grant/i.test(said) && r.status !== 0) inconclusive(`the build never started: no build grant within ${WAIT_MINUTES} minutes: ${said}`);
  return r.status === 0 ? '' : `scripts/lease ${args.join(' ')} failed: ${said}`;
}
const TARGET = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
const targetOf = (without?: CompiledOut): string => (without ? join(REPO, 'target', `acceptance-476-${without}`) : TARGET);
export function useGpu(without?: CompiledOut): () => string {
  let dir = ''; let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-476-bin-'));
    error = leasedBuild(targetOf(without), without);
    if (error === '') copyFileSync(join(targetOf(without), 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  const name = without ? `deep-gpu built with --features test-seam,${without}` : 'deep-gpu built with the test seam';
  return () => { expect(error, `${name} builds`).toBe(''); return join(dir, 'deep-gpu'); };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-476-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}
export function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

export const view3d = (out: string, name: string, doc: JsonObject, size: [number, number], fields: JsonObject): JsonObject =>
  ({ call: 'view3d', doc: writeJson(out, name, doc), size, receipt: true, ...fields });

export type Planted =
  | 'reflections_past_max_roughness' | 'probe_trace_key_omits_lights' | 'hit_shader_drops_film' | 'reflection_fresnel_untinted'
  | 'render_back_runs_edge_filter' | 'render_back_reads_indirect_history';
const HARDWARE_YES = { hardware: 'yes', emulated: 'no' };
export function runWithRays(bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
  const args = ['run', '--ray-verdicts', writeJson(out, 'verdicts', HARDWARE_YES), ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${tilde(args.join(' '))}`;
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls: [{ call: 'adapter' }, ...calls] })}\n`, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 * 1024, timeout: 3_000_000, killSignal: 'SIGKILL', env: cleanEnv() });
  expect(r.error, `${name} ran: ${r.error?.message}`).toBeUndefined();
  const stdout = r.stdout ?? '';
  expect(r.status, `${name} exited 0 (${r.signal ?? 'no signal'}); stdout: ${tilde(stdout.slice(0, 1500))}; stderr: ${tilde((r.stderr ?? '').slice(-3000))}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${name}: one output line per input line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} answered the run: ${tilde(shown(answer))}`).toBe(true);
  const replies = arr(answer['replies'], `${name}: replies`).map((x, i) => obj(x, `${name}: replies[${i}]`));
  expect(replies.length, `${name}: one reply per call`).toBe(calls.length + 1);
  const [adapter, ...rest] = replies;
  const granted = Array.isArray(adapter!['granted']) ? adapter!['granted'] : [];
  if (!granted.includes('ray_query')) blocked(`this Mac's adapter grants no ray queries (granted ${shown(granted)}, ray class ${shown(adapter!['ray_class'])}), so rays can't be drawn here`);
  return rest;
}

export function framesOf(reply: JsonObject, what: string): JsonObject[] {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  expect(reply['code'], `${what} was drawn, not refused: ${tilde(shown(reply))}`).toBeUndefined();
  return arr(reply['frames'], `${what}: frames`).map((f, i) => obj(f, `${what}: frames[${i}]`));
}
export function frameAt(reply: JsonObject, n: number, what: string): JsonObject {
  const f = framesOf(reply, what).filter((x) => x['frame'] === n).at(-1);
  expect(f, `${what}: frame ${n} is in the reply`).toBeDefined();
  return f!;
}
export function expectLight(reply: JsonObject, light: 'rays' | 'without_history', what: string): void {
  framesOf(reply, what);
  const receipt = obj(reply['receipt'], `${what}: the receipt`);
  expect(str(receipt['light'], `${what}: receipt.light`), `${what}: the receipt names the light that drew it`).toBe(light);
}
export function irradianceAt(frame: JsonObject, what: string): { position: V3; lux: number }[] {
  return arr(frame['probe_points'], `${what}: probe_points`).map((p, i) => {
    const row = obj(p, `${what}: probe_points[${i}]`);
    const position = arr(row['position'], `${what}: probe_points[${i}].position`).map((v) => num(v, 'position')) as V3;
    const e = arr(row['irradiance'], `${what}: probe_points[${i}].irradiance`).map((v) => num(v, 'irradiance'));
    return { position, lux: (e[0]! + e[1]! + e[2]!) / 3 };
  });
}
export const hashOf = (frame: JsonObject, what: string): string => str(frame['pixel_hash'], `${what}: the frame's pixel hash`);
export const passesOf = (frame: JsonObject, what: string): string[] => Object.keys(obj(frame['passes_ms'], `${what}: passes_ms`));

function readNamed(out: string, hash: JsonValue | undefined, ext: string, what: string): Buffer {
  expect(hash, `${what} is written, named by a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  const file = readFileSync(join(out, `${String(hash)}.${ext}`));
  expect(sha256(file), `${what}'s file hashes to its name`).toBe(hash);
  return file;
}
export interface Linear { width: number; height: number; at: (x: number, y: number) => [number, number, number] }
export function linearOf(out: string, frame: JsonObject, size: [number, number], what: string): Linear {
  const file = readNamed(out, frame['linear'], 'f32', `${what}: the linear target`);
  expect(file.length, `${what}: the linear target holds ${size[0]} × ${size[1]} f32 RGBA pixels`).toBe(size[0] * size[1] * 16);
  return { width: size[0], height: size[1], at: (x, y) => { const o = (y * size[0] + x) * 16; return [file.readFloatLE(o), file.readFloatLE(o + 4), file.readFloatLE(o + 8)]; } };
}
export function patchMean(img: Linear, cx: number, cy: number, r: number): [number, number, number] {
  const s: [number, number, number] = [0, 0, 0]; let n = 0;
  for (let y = Math.round(cy) - r; y <= Math.round(cy) + r; y++) for (let x = Math.round(cx) - r; x <= Math.round(cx) + r; x++) {
    const c = img.at(x, y); s[0] += c[0]; s[1] += c[1]; s[2] += c[2]; n++;
  }
  return [s[0] / n, s[1] / n, s[2] / n];
}
export const finalPng = (out: string, frame: JsonObject, what: string): Buffer => readNamed(out, frame['final'], 'png', `${what}: the final target`);

interface Chunk { type: string; data: Buffer }
function chunksOf(png: Buffer): Chunk[] {
  const out: Chunk[] = [];
  for (let o = 8; o < png.length;) {
    const len = png.readUInt32BE(o); const type = png.toString('latin1', o + 4, o + 8);
    out.push({ type, data: png.subarray(o + 8, o + 8 + len) });
    o += 12 + len;
  }
  return out;
}
export interface Image { width: number; height: number; rgba: Uint8Array }
export function decodePng(png: Buffer): Image {
  const chunks = chunksOf(png); const head = chunks.find((c) => c.type === 'IHDR')!.data;
  const width = head.readUInt32BE(0); const height = head.readUInt32BE(4); const type = head[9]!;
  expect(head[8] === 8 && (type === 6 || type === 2) && head[12] === 0, 'the final target is an 8-bit RGB or RGBA PNG, not interlaced').toBe(true);
  const bpp = type === 6 ? 4 : 3; const stride = width * bpp;
  const raw = inflateSync(Buffer.concat(chunks.filter((c) => c.type === 'IDAT').map((c) => c.data)));
  const px = new Uint8Array(height * stride); const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    for (let i = 0; i < stride; i++) {
      const x = raw[y * (stride + 1) + 1 + i]!;
      const a = i >= bpp ? px[y * stride + i - bpp]! : 0; const b = y > 0 ? px[(y - 1) * stride + i]! : 0; const c = i >= bpp && y > 0 ? px[(y - 1) * stride + i - bpp]! : 0;
      const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
      const pred = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter]!;
      px[y * stride + i] = (x + pred) & 255;
    }
    for (let k = 0; k < width; k++) for (let ch = 0; ch < 4; ch++) rgba[(y * width + k) * 4 + ch] = ch < bpp ? px[y * stride + k * bpp + ch]! : 255;
  }
  return { width, height, rgba };
}
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function chunk(type: string, body: Buffer): Buffer {
  const tb = Buffer.concat([Buffer.from(type, 'latin1'), body]);
  let c = 0xffffffff; for (const x of tb) c = CRC[(c ^ x) & 255]! ^ (c >>> 8);
  const len = Buffer.alloc(4); len.writeUInt32BE(body.length); const crc = Buffer.alloc(4); crc.writeUInt32BE((c ^ 0xffffffff) >>> 0);
  return Buffer.concat([len, tb, crc]);
}
export function apngOf(pngs: readonly Buffer[], fps: number): Buffer {
  const head = chunksOf(pngs[0]!).find((c) => c.type === 'IHDR')!.data;
  const parts = [Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head)];
  const actl = Buffer.alloc(8); actl.writeUInt32BE(pngs.length, 0); parts.push(chunk('acTL', actl));
  let seq = 0;
  pngs.forEach((png, k) => {
    const chunks = chunksOf(png);
    expect(chunks.find((c) => c.type === 'IHDR')!.data.equals(head), `frame ${k} of the recording has the first frame's size and format`).toBe(true);
    const fctl = Buffer.alloc(26); fctl.writeUInt32BE(seq++, 0); fctl.writeUInt32BE(head.readUInt32BE(0), 4); fctl.writeUInt32BE(head.readUInt32BE(4), 8);
    fctl.writeUInt16BE(1, 20); fctl.writeUInt16BE(fps, 22); parts.push(chunk('fcTL', fctl));
    for (const c of chunks.filter((x) => x.type === 'IDAT')) {
      if (k === 0) { parts.push(chunk('IDAT', c.data)); continue; }
      const n = Buffer.alloc(4); n.writeUInt32BE(seq++); parts.push(chunk('fdAT', Buffer.concat([n, c.data])));
    }
  });
  parts.push(chunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(parts);
}

const STATUS: JsonObject = {
  pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464',
};
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
export interface LookOptions { tone?: 'none' | 'filmic'; exposure?: number; live?: number; export?: number; history?: boolean }
export function look(o: LookOptions = {}): JsonObject {
  return {
    id: 'look-476', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #476 acceptance look.',
    palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3' },
    roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone' },
    themes: { light: {}, dark: {} },
    fonts: {
      body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
      mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    },
    tone_map: o.tone ?? 'none', exposure: o.exposure ?? -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
    status: { ...STATUS }, status_treatment: { core_min_px: 4, glyph: { ...GLYPHS } }, min_distance: 0.1,
    attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
    samples: { live: o.live ?? 1, export: o.export ?? 1, at_rest: 'none' },
    filter: 'box', filter_px: 1, vary: ['pixel'], sequence: 'r2', motion_blur: 'none',
    ...(o.history ? { history: { mode: 'antialias', window: 8 } } : {}),
  };
}

export const AGENT = 'agent:sess-alpha';
export function sceneDoc(id: string, size: [number, number], items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  const withIds: JsonObject = {};
  Object.entries(items).forEach(([key, item], k) => { withIds[key] = { id: key, name: key, order: `a${String(k).padStart(4, '0')}`, layer: 'main', ...item }; });
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #476 acceptance fixture.`, size, camera: 'cam', transport: { span: '10s' },
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' }, layers: { main: { writer: AGENT, title: 'main', order: 'a0' } }, ...extra, items: withIds,
  };
}
export const box = (size: V3, pos: V3, extra: JsonObject = {}): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, ...extra });
export const material = (params: JsonObject): JsonObject => ({ kind: 'material@1', params });
export const matte = (rho: number): JsonObject => material({ base_color: [rho, rho, rho, 1], roughness: 1, specular_level: 0 });
export const ortho = (position: V3, target: V3, width: number): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'orthographic', position, target, view_width: width, near: 0.05, far: 50 } });
export const DARK_SKY: JsonObject = { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } };
export function channel(path: string, keys: [number, number][]): JsonObject {
  const k: JsonObject = {};
  keys.forEach(([t, value], i) => { k[`k${i}`] = { t: `${t}s`, value, interp: 'linear' }; });
  return { target: path, type: 'f32', keys: k };
}
export const set = (id: string, path: string, value: JsonValue): JsonObject => ({ op: 'set', id, path: `items/${id}/${path}`, value });
