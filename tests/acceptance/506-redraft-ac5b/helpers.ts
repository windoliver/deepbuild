import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
type V3 = [number, number, number];

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const CARGO_ENV: NodeJS.ProcessEnv = {
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  NO_COLOR: '1',
  ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
};
const BUILD = ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full'];
const MIB = 1024 * 1024;
export const TIMEOUT = 1_800_000;

const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const brief = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${brief(v, 800)}`).toBe(true);
  return v as JsonObject;
}
function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${brief(v, 800)}`).toBe(true);
  return v as JsonValue[];
}
const sha256 = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');

export function useDeepShow(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-506-ac5b-bin-'));
    const r = spawnSync('cargo', BUILD, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...CARGO_ENV } });
    if (r.error) error = `cargo could not run: ${r.error.message}`;
    else if (r.status !== 0) error = `cargo ${BUILD.join(' ')} failed:\n${(r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download/.test(l)).join('\n').slice(-4000)}`;
    else copyFileSync(join(TARGET, 'debug', 'deep-show'), join(dir, 'deep-show'));
  }, 7_200_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => {
    expect(error, `deep-show builds: cargo ${BUILD.join(' ')}`).toBe('');
    return join(dir, 'deep-show');
  };
}

export function useFolders(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-506-ac5b-')); made.push(d); return d; };
}

const SESSION = 'sess-506';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-506', name: 'Test agent: card over 3D', process: { pid: 4200, start: 1_000 } } };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 4200, ppid: 1, start: 1_000 }];
export const CARD_DOC = '01JB506D000000000000000051';
export const PLAIN_DOC = '01JB506D000000000000000052';
export const CARD_PANEL = 'card';
export const PLAIN_PANEL = 'plain';

export function runShow(bin: string, evidence: string, calls: JsonObject[], what: string): JsonObject[] {
  const scenario: JsonObject = {
    evidence, sessions: SESSIONS, processes: PROCESSES,
    panels: { [CARD_PANEL]: { rect: [0, 0, 640, 360] }, [PLAIN_PANEL]: { rect: [0, 360, 640, 360] } },
    docs: { [CARD_DOC]: { panel: CARD_PANEL }, [PLAIN_DOC]: { panel: PLAIN_PANEL } },
    calls,
  };
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 2048 * MIB, timeout: TIMEOUT, killSignal: 'SIGKILL' });
  expect(r.error?.message ?? '', `${what}: deep-show run ran within its timeout`).toBe('');
  const stdout = r.stdout ?? '';
  expect(r.status, `${what}: deep-show run exits 0; stdout: ${stdout.slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: deep-show run writes one answer line`).toBe(1);
  const out = obj(JSON.parse(lines[0]!) as JsonValue, `${what}: the answer`);
  expect(out['ok'], `${what}: deep-show run takes the scenario: ${brief(out, 3000)}`).toBe(true);
  const replies = arr(out['replies'], `${what}: replies`).map((v, i) => obj(v, `${what}: replies[${i}]`));
  expect(replies.length, `${what}: one reply per call`).toBe(calls.length);
  return replies;
}

export const present = (doc: string, document: JsonObject): JsonObject => ({ call: 'deep_show', session: SESSION, doc, document, include: ['issues'] });
export const key = (k: string): JsonObject => ({ call: 'input', panel: CARD_PANEL, event: { type: 'key', key: k } });
export const scope = (): JsonObject => ({ call: 'scope', panel: CARD_PANEL });
export const view = (panel: string): JsonObject => ({ call: 'view', panel });

export function presented(reply: JsonObject, what: string): void {
  const errors = (Array.isArray(reply['issues']) ? reply['issues'] : []).filter(isObject).filter((i) => i['severity'] === 'error');
  expect(reply['outcome'], `${what} is presented; the reply: ${brief(reply, 2500)}`).toBe('presented');
  expect(errors, `${what} is presented with no error`).toEqual([]);
}

export const focusOf = (reply: JsonObject, what: string): JsonValue => obj(reply['state'], `${what}: state`)['focus'] ?? null;

function storeEvidence(evidence: string, bytes: Buffer): string {
  const h = sha256(bytes);
  mkdirSync(join(evidence, h.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, h.slice(0, 2), h.slice(2)), bytes);
  return h;
}

function crc32(b: Buffer): number {
  let c = 0xffffffff;
  for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; }
  return (c ^ 0xffffffff) >>> 0;
}
function pngOf(w: number, h: number, rgbAt: (x: number, y: number) => V3): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, c]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(rgbAt(x, y), y * (w * 3 + 1) + 1 + x * 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

export function storeLampPhoto(evidence: string): string {
  return storeEvidence(evidence, pngOf(72, 38, (x, y) => (y < 19 ? [240, 200, 90] : x < 36 ? [60, 50, 40] : [120, 90, 60])));
}

export interface Image { width: number; height: number; rgba: Uint8Array }
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
function decodePng(file: Buffer): Image {
  let p = 8; let width = 0; let height = 0; let depth = 0; let color = 0; let interlace = 0;
  const data: Buffer[] = [];
  while (p < file.length) {
    const len = file.readUInt32BE(p); const type = file.toString('latin1', p + 4, p + 8); const body = file.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; interlace = body[12]!; } else if (type === 'IDAT') data.push(body); else if (type === 'IEND') break;
    p += 12 + len;
  }
  if (depth !== 8 || (color !== 2 && color !== 6) || interlace !== 0) throw Error(`PNG is depth ${depth}, color type ${color}, interlace ${interlace}`);
  const ch = color === 6 ? 4 : 3; const stride = width * ch;
  const raw = inflateSync(Buffer.concat(data));
  const rgba = new Uint8Array(width * height * 4);
  let prev = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)]!;
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= ch ? line[i - ch]! : 0; const b = prev[i]!; const c = i >= ch ? prev[i - ch]! : 0; const x = line[i]!;
      line[i] = (f === 0 ? x : f === 1 ? x + a : f === 2 ? x + b : f === 3 ? x + ((a + b) >> 1) : x + paeth(a, b, c)) & 255;
    }
    for (let x = 0; x < width; x++) {
      for (let k = 0; k < 3; k++) rgba[(y * width + x) * 4 + k] = line[x * ch + k]!;
      rgba[(y * width + x) * 4 + 3] = ch === 4 ? line[x * ch + 3]! : 255;
    }
    prev = line;
  }
  return { width, height, rgba };
}

export function viewImage(evidence: string, reply: JsonObject, what: string): Image {
  const snap = obj(reply['snapshot'], `${what}: the view's snapshot (reply ${brief(reply, 600)})`);
  const h = String(snap['sha256']);
  const path = join(evidence, h.slice(0, 2), h.slice(2));
  expect(existsSync(path), `${what}: the evidence store holds the view's PNG ${h}`).toBe(true);
  const bytes = readFileSync(path);
  expect(sha256(bytes), `${what}: the stored PNG hashes to its name`).toBe(h);
  return decodePng(bytes);
}

export function pixelsApart(a: Image, b: Image, tolerance: number): { count: number; first: string[] } {
  expect([a.width, a.height], 'the two views are the same size').toEqual([b.width, b.height]);
  let count = 0;
  const first: string[] = [];
  for (let i = 0; i < a.width * a.height; i++) {
    const d = Math.max(...[0, 1, 2].map((k) => Math.abs(a.rgba[i * 4 + k]! - b.rgba[i * 4 + k]!)));
    if (d > tolerance) {
      count++;
      if (first.length < 6) first.push(`(${i % a.width}, ${Math.floor(i / a.width)}) ${[0, 1, 2].map((k) => a.rgba[i * 4 + k]).join(',')} vs ${[0, 1, 2].map((k) => b.rgba[i * 4 + k]).join(',')}`);
    }
  }
  return { count, first };
}

export const CARD = { frame: [160, 120] as [number, number], offset: [-80, 40] as [number, number], close: [132, 4, 24, 24] };
export const CLOSE_CONTROL = 'card-close';
export const CLOSE_BUTTON = 'card-close-button';

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Made by the #506 acceptance tests at test time.' };

export function room(id: string, photo: string | null): JsonObject {
  const box = (size: V3, pos: V3, role: string): JsonObject => ({ kind: 'mark.box@1', params: { size, paint: { fill: { role } } }, at: { pos } });
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 1.5, 5], target: [0, 0.9, 0], fov: 50, near: 0.05, far: 100 } },
    floor: box([8, 0.1, 8], [0, -0.05, 0], 'muted'),
    wall: box([8, 3, 0.1], [0, 1.5, -2.5], 'raised'),
    lamp: box([0.3, 1.6, 0.3], [0, 0.8, -1.4], 'accent'),
    sofa: box([2.2, 0.8, 0.9], [0, 0.4, 0.3], 'session_readout'),
  };
  if (photo !== null) {
    Object.assign(items, {
      'card-frame': { kind: 'frame@1', params: { box: [0, 0, ...CARD.frame], role: 'card' } },
      'card-bg': { kind: 'rect@1', parent: 'card-frame', params: { box: [0, 0, ...CARD.frame], paint: { fill: { role: 'raised' } } } },
      'card-title': { kind: 'text@1', parent: 'card-frame', params: { text: 'Reading lamp', font: 'body', size: 14, box: { w: 120, h: 20 } }, at: { pos: [8, 8, 0] } },
      'card-image': { kind: 'image@1', parent: 'card-frame', params: { asset: photo, box: [8, 36, 144, 76], fit: 'fill', alt: 'The reading lamp, lit' } },
      [CLOSE_BUTTON]: { kind: 'rect@1', parent: 'card-frame', params: { box: CARD.close, paint: { fill: { role: 'ink' } } } },
      card: { kind: 'overlay.frame@1', params: { frame: 'card-frame', anchor: { item: 'lamp', point: [0, 0.8, 0] }, offset: CARD.offset } },
    });
  }
  const ordered: JsonObject = {};
  Object.entries(items).forEach(([k, item], n) => { ordered[k] = { id: k, name: k, order: `a${String(n).padStart(4, '0')}`, ...item }; });
  return {
    format: 1, id, profile: 'scene', title: photo === null ? 'A room with a lamp' : 'A room with a lamp and its card',
    description: 'A floor, a back wall, a lamp and a sofa between the lamp and the camera.',
    size: [640, 360], camera: 'cam', transport: { span: '4s' },
    requires: { modules: { scene3d: '^1', marks2d: '^1', input: '^1' } },
    items: ordered,
    ...(photo === null ? {} : {
      assets: { 'lamp-photo': { sha256: photo, license: LICENSE } },
      controls: { [CLOSE_CONTROL]: { kind: 'toggle', class: 'document', label: 'Close', role: 'button', default: true, binds: ['items/card/visible'], targets: { close: CLOSE_BUTTON } } },
    }),
  };
}
