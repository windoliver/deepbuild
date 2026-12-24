import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V3 = [number, number, number];
export type Size = [number, number];
export type Planted = 'final_sky_shows_ambient' | 'final_light_1ev_bright';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const AC = { 1: 'AC1 #6292.91a6acf7', 2: 'AC2 #6292.3936acd3' } as const;
export const TIMEOUT = 7_200_000;
export const MATCH = { iou: 0.99, exposure: 0.33 };
const WAIT_MINUTES = '60';

const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');
export const shown = (v: unknown, max = 1500): string => { const s = tilde(JSON.stringify(v) ?? String(v)); return s.length > max ? `${s.slice(0, max)}…` : s; };
const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object: ${shown(v)}`).toBe(true);
  return v as JsonObject;
}
function objects(v: JsonValue | undefined, what: string): JsonObject[] {
  expect(Array.isArray(v), `${what} is a list: ${shown(v)}`).toBe(true);
  return (v as JsonValue[]).map((x, i) => obj(x, `${what}[${i}]`));
}
function num(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a finite number: ${shown(v)}`).toBe(true);
  return v as number;
}
const blocked = (reason: string): never => expect.fail(`BLOCKED: ${reason}; this is not a pass`);
export const none = (failures: readonly string[], what: string): void => expect(failures, `${what}:\n  ${failures.join('\n  ')}`).toEqual([]);

const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
function cleanEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  return {
    ...env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0', DEEP_LEASE_WAIT: process.env['DEEP_LEASE_WAIT'] ?? WAIT_MINUTES,
    ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}), ...extra,
  };
}
const TARGET = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
function leasedBuild(): string {
  const args = ['cargo', 'build', '--locked', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu', '--features', 'test-seam'];
  const r = spawnSync(join(REPO, 'scripts', 'lease'), args, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: cleanEnv({ CARGO_TARGET_DIR: TARGET }) });
  if (r.status === 0) return '';
  const said = tilde(`${r.error?.message ?? ''}\n${r.stdout ?? ''}\n${r.stderr ?? ''}`).slice(-4000);
  if (/no grant/i.test(said)) return `INCONCLUSIVE: the build never started, no build grant within its wait: ${said}; this is not a pass`;
  return `scripts/lease ${args.join(' ')} failed: ${said}`;
}
export function useGpu(): () => string {
  let dir = ''; let error = '';
  beforeAll(() => {
    if (process.platform !== 'darwin') return;
    dir = mkdtempSync(join(tmpdir(), 'deep-6292-bin-'));
    error = leasedBuild();
    if (error === '') copyFileSync(join(TARGET, 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => {
    if (process.platform !== 'darwin') blocked(`a final traces rays on macOS's Metal device; this is ${process.platform}`);
    if (error !== '') expect.fail(error);
    return join(dir, 'deep-gpu');
  };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-6292-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => dir;
}

function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}
export function drawn(bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
  const args = ['run', '--ray-verdicts', writeJson(out, 'verdicts', { hardware: 'yes', emulated: 'no' }), ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${tilde(args.join(' '))}`;
  const input = `${JSON.stringify({ out, calls: [{ call: 'adapter' }, ...calls] })}\n`;
  const r = spawnSync(bin, args, { cwd: REPO, input, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 600_000, killSignal: 'SIGKILL', env: cleanEnv() });
  expect(r.status, `${name} exited 0 (${r.error?.message ?? r.signal ?? 'no signal'}); stdout: ${tilde((r.stdout ?? '').slice(0, 1500))}; stderr: ${tilde((r.stderr ?? '').slice(-3000))}`).toBe(0);
  const answer = obj(JSON.parse(r.stdout) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} answered the run: ${shown(answer)}`).toBe(true);
  const [adapter, ...replies] = objects(answer['replies'], `${name}: replies`);
  const granted = Array.isArray(adapter?.['granted']) ? adapter['granted'] : [];
  if (!granted.includes('ray_query')) blocked(`this Mac's adapter grants no ray queries (granted ${shown(granted)}), so no final can be traced here`);
  expect(replies.length, `${name}: one reply per call`).toBe(calls.length);
  return replies;
}
export function realtimeCall(out: string, doc: JsonObject, size: Size): JsonObject {
  return {
    call: 'view3d', class: 'export', doc: writeJson(out, String(doc['id']), doc), look: LOOK, size, fps: 30, from: 0, frames: 1, capture: 'every',
    targets: ['final', 'linear', 'ids'], receipt: true,
  };
}
export const finalCall = (out: string, doc: JsonObject, size: Size, samples: number, match = MATCH): JsonObject =>
  ({ ...realtimeCall(out, doc, size), export: { frames: 'path_traced', path: { samples }, match } });

export interface Matched { item: string; iou: number; ev: number }
const matchRows = (rows: JsonObject[], what: string): Matched[] =>
  rows.map((m, i) => ({ item: String(m['item']), iou: num(m['iou'], `${what}[${i}].iou`), ev: num(m['ev'], `${what}[${i}].ev`) }));
export function refusedByMatch(reply: JsonObject, what: string): Matched[] {
  expect(reply['code'], `${what} is refused: ${shown(reply)}`).toBe('failed');
  expect(reply['frames'], `${what} gives no frame`).toBeUndefined();
  return matchRows(objects(reply['issues'], `${what}: issues`).filter((i) => i['check'] === 'final.match'), `${what}: final.match issues`);
}
export function frameOf(reply: JsonObject, what: string): JsonObject {
  expect(reply['code'], `${what} is drawn, not refused: ${shown(reply)}`).toBeUndefined();
  const frames = objects(reply['frames'], `${what}: frames`);
  expect(frames.length, `${what} gives its one frame`).toBe(1);
  return frames[0]!;
}
export function expectMatched(reply: JsonObject, item: string, what: string): void {
  frameOf(reply, what);
  const rows = matchRows(objects(obj(obj(reply['receipt'], `${what}: receipt`)['final'], `${what}: receipt.final`)['match'], `${what}: final.match`), `${what}: final.match`);
  expect(rows.map((m) => m.item), `final.match read ${item}: ${shown(rows)}`).toContain(item);
  const off = rows.filter((m) => m.iou < MATCH.iou || Math.abs(m.ev) > MATCH.exposure);
  expect(off, `final.match holds every item of ${what} within its limits`).toEqual([]);
}

function targetFile(out: string, frame: JsonObject, target: string, ext: string, what: string): Buffer {
  expect(frame[target], `${what}: the ${target} target is written, named by a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  return readFileSync(join(out, `${String(frame[target])}.${ext}`));
}
export type Reader = (x: number, y: number) => V3;
export function linearOf(out: string, frame: JsonObject, size: Size, what: string): Reader {
  const file = targetFile(out, frame, 'linear', 'f32', what);
  expect(file.length, `${what}: the linear target holds ${size[0]} × ${size[1]} f32 RGBA pixels`).toBe(size[0] * size[1] * 16);
  return (x, y) => [0, 4, 8].map((c) => file.readFloatLE((y * size[0] + x) * 16 + c)) as V3;
}
interface Image { width: number; rgba: Uint8Array }
function decodePng(png: Buffer, size: Size, what: string): Image {
  let pos = 8; let color = 0; const idat: Buffer[] = [];
  while (pos < png.length) {
    const len = png.readUInt32BE(pos); const type = png.subarray(pos + 4, pos + 8).toString('latin1'); const body = png.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') { color = body[9]!; expect([body.readUInt32BE(0), body.readUInt32BE(4), body[8], body[12]], `${what} is an 8-bit PNG of the frame's size, without interlace`).toEqual([...size, 8, 0]); }
    if (type === 'IDAT') idat.push(body);
    pos += 12 + len;
  }
  const channels = color === 6 ? 4 : 3;
  expect([2, 6], `${what} is an RGB or RGBA PNG`).toContain(color);
  const [width, height] = size; const raw = inflateSync(Buffer.concat(idat)); const stride = width * channels;
  const rows = new Uint8Array(stride * height); const rgba = new Uint8Array(width * height * 4).fill(255);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? rows[y * stride + i - channels]! : 0; const b = y > 0 ? rows[(y - 1) * stride + i]! : 0;
      const c = i >= channels && y > 0 ? rows[(y - 1) * stride + i - channels]! : 0;
      const pa = Math.abs(b - c); const pb = Math.abs(a - c); const pc = Math.abs(a + b - 2 * c);
      const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      rows[y * stride + i] = (raw[y * (stride + 1) + 1 + i]! + [0, a, b, (a + b) >> 1, paeth][filter]!) & 255;
    }
  }
  for (let k = 0; k < width * height; k++) for (let c = 0; c < channels; c++) rgba[k * 4 + c] = rows[k * channels + c]!;
  return { width, rgba };
}
export function pictureOf(out: string, frame: JsonObject, size: Size, what: string): Reader {
  const image = decodePng(targetFile(out, frame, 'final', 'png', what), size, `${what}'s picture`);
  return (x, y) => [...image.rgba.subarray((y * image.width + x) * 4, (y * image.width + x) * 4 + 3)] as V3;
}
export type Ids = (x: number, y: number) => string | null;
export function idsOf(out: string, frame: JsonObject, size: Size, what: string): Ids {
  const image = decodePng(targetFile(out, frame, 'ids', 'png', what), size, `${what}'s object-ID pass`);
  const picks = obj(frame['picks'], `${what}: picks`); const bytes = Buffer.from(image.rgba.buffer);
  return (x, y) => {
    const pick = bytes.readUInt32LE((y * image.width + x) * 4);
    return pick === 0 ? null : String(picks[String(pick)] ?? `unknown pick ${pick}`);
  };
}
export function pixelsWhere(size: Size, keep: (x: number, y: number) => boolean): Size[] {
  const kept: Size[] = [];
  for (let y = 0; y < size[1]; y++) for (let x = 0; x < size[0]; x++) if (keep(x, y)) kept.push([x, y]);
  return kept;
}

const LOOK: JsonObject = {
  id: 'look-6292-plain', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #6292 acceptance look: a light plain ground, no tone map, an exposure of scale 0.5.',
  palette: { paper: '#d9dde3', graphite: '#1b1d22', slate: '#8b8f97', stone: '#b4b8be' },
  roles: { ground: 'paper', ink: 'graphite', muted: 'slate', stone: 'stone' },
  themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'none', exposure: 1 - Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
  status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
  status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
  min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
  samples: { live: 1, export: 1, at_rest: 'none' }, filter: 'box', filter_px: 1, vary: ['pixel'], sequence: 'r2', motion_blur: 'none',
};

export function sceneDoc(id: string, size: Size, items: Record<string, JsonObject>): JsonObject {
  const placed = Object.entries(items).map(([key, item], k): [string, JsonObject] => [key, { id: key, name: key, order: `a${String(k).padStart(4, '0')}`, layer: 'main', ...item }]);
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #6292 acceptance fixture.`, size, camera: 'cam', seed: 6292, transport: { span: '10s' },
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' }, layers: { main: { writer: 'agent:sess-alpha', title: 'main', order: 'a0' } }, items: Object.fromEntries(placed),
  };
}
export const box = (size: V3, pos: V3, material: string): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, material });
export const matte = (rgb: V3): JsonObject => ({ kind: 'material@1', params: { base_color: [...rgb, 1], metallic: 0, roughness: 1, specular_level: 0, diffuse_roughness: 0 } });
