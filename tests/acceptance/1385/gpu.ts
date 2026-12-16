import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { crc32, deflateSync, inflateSync } from 'node:zlib';
import { afterAll, beforeAll, expect } from 'vitest';
import { REPO, inconclusive, sha256, show, type Hydro, type JsonObject } from './helpers.ts';

export type V3 = [number, number, number];
export type Planted = 'water_planar_mirror';

export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`reflections draw on macOS's Metal device only; this is ${process.platform}`);
}

const CARGO_ARGS = ['build', '--locked', '--bin', 'deep-gpu'];
export function useGpu(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    if (process.platform !== 'darwin') return;
    dir = mkdtempSync(join(tmpdir(), 'deep-1385-bin-'));
    const pinned = join(homedir(), '.rustup', 'toolchains', '1.99.1-aarch64-apple-darwin', 'bin');
    const env = { ...process.env, PATH: existsSync(pinned) ? `${pinned}${delimiter}${process.env['PATH'] ?? ''}` : process.env['PATH'], CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
    const r = spawnSync('cargo', CARGO_ARGS, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
    error = r.error ? `cargo could not run: ${r.error.message}` : r.status !== 0 ? `cargo ${CARGO_ARGS.join(' ')} failed:\n${(r.stderr ?? '').slice(-4000)}` : '';
    const target = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
    if (!error) copyFileSync(join(target, 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  }, 3_600_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => {
    expect(error, `deep-gpu builds: cargo ${CARGO_ARGS.join(' ')}`).toBe('');
    return join(dir, 'deep-gpu');
  };
}

export function runGpu(bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 3_000_000, killSignal: 'SIGKILL' });
  expect(r.status, `deep-gpu ${args.join(' ')} exits 0: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const answer = JSON.parse((r.stdout ?? '').trim().split('\n').pop() || '{}') as JsonObject;
  expect(answer['ok'], `deep-gpu ${args.join(' ')} accepted the scenario: ${show(answer)}`).toBe(true);
  const replies = answer['replies'] as JsonObject[];
  expect(replies.length, 'one reply per call').toBe(calls.length);
  return replies;
}

export function frameFiles(reply: JsonObject, target: string, what: string): string[] {
  expect(reply['code'], `${what} was answered, not refused: ${show(reply)}`).toBeUndefined();
  return (reply['frames'] as JsonObject[]).map((f, i) => {
    const h = String(f[target]);
    expect(h, `${what}: frame ${i}'s ${target} is named by a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
    return h;
  });
}
export function readNamed(out: string, hash: string, ext: string): Buffer {
  const file = readFileSync(join(out, `${hash}.${ext}`));
  expect(sha256(file), `${hash}.${ext} hashes to its name`).toBe(hash);
  return file;
}

export function stage(out: string, name: string, bytes: Buffer): { sha: string; path: string } {
  const sha = sha256(bytes);
  const path = join(out, name);
  writeFileSync(path, bytes);
  return { sha, path };
}

export const look3d = (id: string, change: JsonObject = {}): JsonObject => ({
  id, format: 1, basis: 'physical', license: 'Apache-2.0', description: `The #1385 acceptance look ${id}.`,
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', white: '#ffffff' },
  roles: { ground: 'night', ink: 'graphite', muted: 'slate' },
  themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
  status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
  min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
  tone_map: 'filmic', exposure: 0, finish: [], deband: 'none', bloom: 'none', ao: 'none', ground_3d: { kind: 'none' },
  ...change,
});

export function hydroScene(id: string, size: [number, number], h: Hydro, plate: { size: [number, number]; spacing: number }, bed: string, surface: string, cam: JsonObject, extra: JsonObject = {}): JsonObject {
  const items: Record<string, JsonObject> = {
    cam,
    sky: { kind: 'sky@1', params: { top: [0.15, 0.3, 0.75, 1], low: [0.6, 0.7, 0.85, 1], ambient_top: [0.25, 0.25, 0.25], ambient_low: [0.1, 0.1, 0.1] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-35, 30, 0] } },
    rock: { kind: 'material@1', params: { base_color: [0.45, 0.42, 0.36, 1], roughness: 0.9 } },
    'river-water': { kind: 'material@1', params: { roughness: 0.05, water: { waves: { wind: { speed: 0, direction: 0 } }, ripples: { strength: 0 }, rain: 0, foam: { threshold: 1 }, flow: 'none' } } },
    ground: { kind: 'plate@1', params: { terrain: { height: { heightmap: { sha256: bed, range: h.receipt.range } }, size: plate.size, spacing: plate.spacing, tile: 64, lod_levels: 1 } }, material: 'rock' },
    water: { kind: 'mesh.asset@1', params: { sha256: surface, node: 0 }, material: 'river-water' },
  };
  let order = 0;
  const withIds = Object.fromEntries(Object.entries(items).map(([k, v]) => [k, { id: k, name: k, order: `a${String(order++).padStart(3, '0')}`, layer: 'main', ...v }]));
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #1385 acceptance fixture.`, size, camera: 'cam', seed: 1385,
    transport: { span: '30s' }, requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' },
    layers: { main: { writer: 'agent:sess-alpha', title: 'main', order: 'a0' } }, ...extra, items: withIds,
  };
}
export const camera = (position: V3, target: V3, fov: number): JsonObject => ({ kind: 'camera@1', params: { projection: 'perspective', position, target, fov, near: 0.1, far: 2000 } });

export function pixelRay(position: V3, target: V3, fov: number, size: [number, number], i: number, j: number): V3 {
  const unit = (a: V3): V3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
  const f = unit([target[0] - position[0], target[1] - position[1], target[2] - position[2]]);
  const r = unit([-f[2], 0, f[0]]);
  const u: V3 = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const fl = Math.max(...size) / 2 / Math.tan((fov * Math.PI) / 360);
  const a = (i + 0.5 - size[0] / 2) / fl; const b = -(j + 0.5 - size[1] / 2) / fl;
  return unit([f[0] + a * r[0] + b * u[0], f[1] + a * r[1] + b * u[1], f[2] + a * r[2] + b * u[2]]);
}

export interface Image { width: number; height: number; rgba: Uint8Array }
const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
export function decodePng(file: Buffer): Image {
  let at = 8; let width = 0; let height = 0; let color = 0; const data: Buffer[] = [];
  while (at < file.length) {
    const length = file.readUInt32BE(at); const type = file.toString('latin1', at + 4, at + 8); const body = file.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); color = body[9]!; }
    else if (type === 'IDAT') data.push(body);
    at += 12 + length;
  }
  const channels = color === 6 ? 4 : 3; const stride = width * channels;
  const raw = inflateSync(Buffer.concat(data)); const rgba = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!; const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels]! : 0; const b = previous[i]!; const c = i >= channels ? previous[i - channels]! : 0;
      const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
      const pred = filter === 0 ? 0 : filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >> 1 : pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      line[i] = (line[i]! + pred) & 255;
    }
    for (let x = 0; x < width; x++) for (let k = 0; k < 4; k++) rgba[(y * width + x) * 4 + k] = k < channels ? line[x * channels + k]! : 255;
    previous = line;
  }
  return { width, height, rgba };
}
function chunk(type: string, body: Uint8Array): Buffer {
  const head = Buffer.alloc(8); head.writeUInt32BE(body.length, 0); head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'latin1'), body])) >>> 0, 0);
  return Buffer.concat([head, body, crc]);
}
export function encodeApng(frames: Image[], fps: number): Buffer {
  const { width, height } = frames[0]!;
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 2;
  const actl = Buffer.alloc(8); actl.writeUInt32BE(frames.length, 0);
  const parts: Buffer[] = [SIGNATURE, chunk('IHDR', ihdr), chunk('acTL', actl)];
  let seq = 0;
  frames.forEach((f, n) => {
    const fctl = Buffer.alloc(26);
    fctl.writeUInt32BE(seq++, 0); fctl.writeUInt32BE(width, 4); fctl.writeUInt32BE(height, 8); fctl.writeUInt16BE(1, 20); fctl.writeUInt16BE(fps, 22);
    parts.push(chunk('fcTL', fctl));
    const raw = Buffer.alloc((width * 3 + 1) * height);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) for (let k = 0; k < 3; k++) raw[y * (width * 3 + 1) + 1 + x * 3 + k] = f.rgba[(y * width + x) * 4 + k]!;
    const data = deflateSync(raw, { level: 9 });
    if (n === 0) parts.push(chunk('IDAT', data));
    else { const s = Buffer.alloc(4); s.writeUInt32BE(seq++, 0); parts.push(chunk('fdAT', Buffer.concat([s, data]))); }
  });
  parts.push(chunk('IEND', new Uint8Array(0)));
  return Buffer.concat(parts);
}
