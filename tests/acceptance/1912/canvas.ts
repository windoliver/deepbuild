import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';

type Json = { [key: string]: any };
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const hash = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');

let built = '';
export function deepGpu(): string {
  if (built) return built;
  const env: NodeJS.ProcessEnv = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
  for (const key of Object.keys(env)) if (key.startsWith('GIT_')) delete env[key];
  const args = [join(ROOT, 'scripts/throttle.mjs'), 'build', '--wait', '60', '--', 'cargo', 'build', '--locked', '--bin', 'deep-gpu'];
  const ran = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 });
  if (ran.status !== 0) throw Error(`deep-gpu doesn't build (cargo build --locked --bin deep-gpu): exit ${ran.status}, ${ran.error?.message ?? ''} ${(ran.stdout ?? '').slice(-1500)} ${(ran.stderr ?? '').slice(-3000)}`);
  const dir = mkdtempSync(join(tmpdir(), 'deep-1912-bin-'));
  copyFileSync(join(process.env['CARGO_TARGET_DIR'] ?? join(ROOT, 'target'), 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  built = join(dir, 'deep-gpu');
  return built;
}
export function runGpu(out: string, calls: Json[]): Json[] {
  const ran = spawnSync(deepGpu(), ['run'], { cwd: ROOT, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  if (ran.status !== 0) throw Error(`deep-gpu run exited ${ran.status} (${ran.signal ?? 'no signal'}): ${(ran.stderr ?? '').slice(-2000)}`);
  const answer = JSON.parse((ran.stdout ?? '').trim().split('\n')[0] ?? '{}') as Json;
  if (answer['ok'] !== true || !Array.isArray(answer['replies'])) throw Error(`deep-gpu refused the run: ${JSON.stringify(answer).slice(0, 1500)}`);
  return answer['replies'] as Json[];
}

export type V3 = [number, number, number];
export interface Point { position: V3; normal: V3; uv0: [number, number]; tangent: [number, number, number, number] }
export interface Surface { base_color: V3; alpha: number; metallic: number; roughness: number; normal: V3; emission: V3 }
export function materialAt(out: string, document: Json, material: string, points: Point[], period: [number, number] | null, t = 0): Surface[] {
  const [reply] = runGpu(out, [{ call: 'material_at', document, material, t, period, points }]);
  if (typeof reply?.['refused'] === 'string') throw Error(`the canvas refused ${material}: ${reply['refused']}`);
  const surfaces = reply?.['surfaces'] as Surface[] | undefined;
  if (!Array.isArray(surfaces) || surfaces.length !== points.length) throw Error(`material_at gave no surface per point: ${JSON.stringify(reply).slice(0, 800)}`);
  return surfaces;
}
export function tilePoint(i: number, j: number, size: number, tile: number): Point {
  const u = (i + 0.5) / size;
  const v = (j + 0.5) / size;
  return { position: [u * tile, (1 - v) * tile, 0], normal: [0, 0, 1], uv0: [u, v], tangent: [1, 0, 0, 1] };
}

const unit = (x: number): number => Math.min(1, Math.max(0, x));
const byte = (x: number): number => Math.round(unit(x) * 255);
const srgb = (c: number): number => { const x = unit(c); return x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055; };
export const linear = (code: number): number => { const c = code / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
export const toCode = (lin: number): number => byte(srgb(lin));
export type MapName = 'base_color' | 'normal' | 'metallic' | 'roughness' | 'emission';
export function encoded(map: MapName, s: Surface): [number, number, number, number] {
  if (map === 'base_color') return [toCode(s.base_color[0]), toCode(s.base_color[1]), toCode(s.base_color[2]), byte(s.alpha)];
  if (map === 'emission') return [toCode(s.emission[0]), toCode(s.emission[1]), toCode(s.emission[2]), 255];
  if (map === 'normal') return [byte((s.normal[0] + 1) / 2), byte((s.normal[1] + 1) / 2), byte((s.normal[2] + 1) / 2), 255];
  const v = byte(map === 'metallic' ? s.metallic : s.roughness);
  return [v, v, v, 255];
}

export interface Image { width: number; height: number; rgba: Uint8Array }
export const texel = (im: Image, x: number, y: number): [number, number, number, number] => {
  const o = (y * im.width + x) * 4;
  return [im.rgba[o]!, im.rgba[o + 1]!, im.rgba[o + 2]!, im.rgba[o + 3]!];
};
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
export function decodePng(file: Buffer): Image {
  if (!file.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw Error('not a PNG');
  let at = 8; let width = 0; let height = 0; let depth = 0; let color = 0; let interlace = 0;
  const data: Buffer[] = [];
  while (at < file.length) {
    const len = file.readUInt32BE(at); const type = file.toString('latin1', at + 4, at + 8); const body = file.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; interlace = body[12]!; }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + len;
  }
  if (depth !== 8 || (color !== 2 && color !== 6) || interlace !== 0) throw Error(`PNG is depth ${depth}, color type ${color}, interlace ${interlace}, not 8-bit RGB(A)`);
  const channels = color === 6 ? 4 : 3; const stride = width * channels;
  const raw = inflateSync(Buffer.concat(data));
  const rgba = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels]! : 0; const b = previous[i]!; const c = i >= channels ? previous[i - channels]! : 0; const x = line[i]!;
      const v = filter === 0 ? x : filter === 1 ? x + a : filter === 2 ? x + b : filter === 3 ? x + ((a + b) >> 1) : filter === 4 ? x + paeth(a, b, c) : NaN;
      if (Number.isNaN(v)) throw Error(`PNG filter ${filter}`);
      line[i] = v & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      rgba[o] = line[x * channels]!; rgba[o + 1] = line[x * channels + 1]!; rgba[o + 2] = line[x * channels + 2]!; rgba[o + 3] = channels === 4 ? line[x * channels + 3]! : 255;
    }
    previous = line;
  }
  return { width, height, rgba };
}
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b: Buffer): number { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type: string, body: Buffer): Buffer {
  const head = Buffer.alloc(8); head.writeUInt32BE(body.length, 0); head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, crc]);
}
export function encodePng(w: number, h: number, at: (x: number, y: number) => readonly number[]): Buffer {
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = at(x, y); const o = y * (w * 4 + 1) + 1 + x * 4;
    raw[o] = c[0]!; raw[o + 1] = c[1]!; raw[o + 2] = c[2]!; raw[o + 3] = c[3] ?? 255;
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

export const step = (op: string, args: Json = {}): Json => ({ op, args });
export const boundedPosition = (): Json => ({ world: step('position@1', { space: 'world' }), pos: step('clamp@1', { x: 'world', lo: -16, hi: 16 }) });
export const opItem =(about: string, steps: Json, outputs: Json): Json =>
  ({ kind: 'gpu.material@1', params: { about, origin: 'composed', inputs: {}, steps, outputs, cost: { ns_per_px: 200 } } });
export function bakeDocument(id: string, items: Record<string, Json>): Json {
  const withIds: Json = {};
  let order = 0;
  for (const [key, item] of Object.entries(items)) withIds[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, ...item };
  return { format: 1, id, profile: 'scene', title: id, description: `${id}: a #1912 acceptance fixture.`, requires: { modules: { scene3d: '^1' } }, items: withIds };
}

export function look(): Json {
  return {
    id: 'look-1912', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #1912 acceptance look.',
    palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3', sand: '#e6d3a3' },
    roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone', sand: 'sand' },
    themes: { light: {}, dark: {} },
    fonts: {
      body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
      mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    },
    tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
    status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
    status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } }, min_distance: 0.1,
    attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
  };
}
export function sceneDocument(id: string, size: [number, number], items: Record<string, Json>): Json {
  const withIds: Json = {};
  let order = 0;
  for (const [key, item] of Object.entries(items)) withIds[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, layer: 'main', ...item };
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #1912 acceptance fixture.`, size, camera: 'cam', transport: { span: '2s' },
    requires: { modules: { scene3d: '^1' } }, layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } }, items: withIds,
  };
}

export interface GltfMesh { positions: number[][]; normals: number[][]; tangents: number[][]; uv0: number[][]; uv1: number[][]; faces: number[][] }
export function gltf(m: GltfMesh): Buffer {
  const pack = (rows: number[][]): Buffer => { const b = Buffer.alloc(rows.length * rows[0]!.length * 4); rows.flat().forEach((v, i) => b.writeFloatLE(v, i * 4)); return b; };
  const idx = Buffer.alloc(m.faces.length * 12);
  m.faces.flat().forEach((v, i) => idx.writeUInt32LE(v, i * 4));
  const parts = [pack(m.positions), pack(m.normals), pack(m.tangents), pack(m.uv0), pack(m.uv1), idx];
  const types = ['VEC3', 'VEC3', 'VEC4', 'VEC2', 'VEC2', 'SCALAR'];
  let offset = 0;
  const bufferViews = parts.map((p) => { const v = { buffer: 0, byteOffset: offset, byteLength: p.length }; offset += p.length; return v; });
  const lo = [0, 1, 2].map((k) => Math.min(...m.positions.map((p) => Math.fround(p[k]!))));
  const hi = [0, 1, 2].map((k) => Math.max(...m.positions.map((p) => Math.fround(p[k]!))));
  const accessors = parts.map((_, i) => ({ bufferView: i, componentType: i === 5 ? 5125 : 5126, count: i === 5 ? m.faces.length * 3 : m.positions.length, type: types[i]!, ...(i === 0 ? { min: lo, max: hi } : {}) }));
  const doc = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TANGENT: 2, TEXCOORD_0: 3, TEXCOORD_1: 4 }, indices: 5, mode: 4 }] }],
    accessors, bufferViews,
    buffers: [{ byteLength: offset, uri: `data:application/octet-stream;base64,${Buffer.concat(parts).toString('base64')}` }],
  };
  return Buffer.from(JSON.stringify(doc));
}
export function tilePlane(tile: number): GltfMesh {
  const corners = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const uv = corners.map(([x, y]) => [x!, 1 - y!]);
  return { positions: corners.map(([x, y]) => [x! * tile, y! * tile, 0]), normals: corners.map(() => [0, 0, 1]), tangents: corners.map(() => [1, 0, 0, 1]), uv0: uv, uv1: uv, faces: [[0, 1, 2], [0, 2, 3]] };
}
export function writeAsset(dir: string, name: string, bytes: Buffer): { sha: string; path: string } {
  const path = join(dir, name);
  writeFileSync(path, bytes);
  return { sha: hash(bytes), path };
}
export function frame(out: string, reply: Json | undefined, what: string): Image {
  if (reply?.['code'] !== undefined) throw Error(`${what}: view3d refused: ${JSON.stringify(reply).slice(0, 1200)}`);
  const f = (reply?.['frames'] as Json[] | undefined)?.find((x) => x['frame'] === 0);
  const sha = f?.['final'];
  if (typeof sha !== 'string' || !/^[0-9a-f]{64}$/.test(sha)) throw Error(`${what}: frame 0 has no final target: ${JSON.stringify(reply).slice(0, 1200)}`);
  const bytes = readFileSync(join(out, `${sha}.png`));
  if (hash(bytes) !== sha) throw Error(`${what}: the final target doesn't hash to its name`);
  return decodePng(bytes);
}
