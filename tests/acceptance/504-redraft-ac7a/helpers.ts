import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type Rgb = [number, number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
export const TIMEOUT = 3_600_000;
export const AC7 = '#504.94ba2936';

export const FLICKS = 705_600_000;
export const fl = (seconds: number): number => Math.round(seconds * FLICKS);

export const show = (v: unknown, n = 1200): string => JSON.stringify(v)?.slice(0, n) ?? 'undefined';
export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${show(v, 600)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${show(v, 600)}`).toBe(true);
  return v as JsonValue[];
}
export function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string, got ${show(v, 600)}`).toBe('string');
  return v as string;
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 30).join('\n  ')}`).toEqual([]);
}

export function useDeepShow(): () => string {
  let dir = '';
  let error = '';
  let bin = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-504-ac7a-bin-'));
    bin = join(dir, 'deep-show');
    const args = ['cargo', 'build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full'];
    const r = spawnSync(join(REPO, 'scripts', 'lease'), args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const quiet = (text: string): string => text.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download|Updating|Locking/.test(l)).join('\n').slice(-4000);
    error = r.error ? `scripts/lease could not run: ${r.error.message}` : r.status !== 0 ? `scripts/lease ${args.join(' ')} failed:\n${quiet(r.stderr ?? '')}` : '';
    if (error === '') copyFileSync(join(TARGET, 'debug', 'deep-show'), bin);
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => {
    expect(error, 'deep-show builds with --no-default-features --features full').toBe('');
    return bin;
  };
}

export function tempDir(): string {
  return mkdtempSync(join(tmpdir(), 'deep-504-ac7a-'));
}

export const DOC = '01JB504A000000000000000007';
export const PANEL = 'main';
const YOU = { pid: 3002, start: 3_000 };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }];

export function scenario(evidence: string, calls: JsonObject[]): JsonObject {
  return {
    evidence, sessions: {}, processes: PROCESSES,
    panels: { [PANEL]: { rect: [0, 0, 1280, 720] } }, docs: { [DOC]: { panel: PANEL } },
    clock: { refresh_hz: 60, lead: 0, check: 0 }, calls,
  };
}

export function runScenario(bin: string, sc: JsonObject, what: string): JsonObject[] {
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: TIMEOUT, killSignal: 'SIGKILL' });
  expect(r.error, `${what}: deep-show run starts and finishes`).toBeUndefined();
  expect(r.status, `${what}: deep-show run exits 0; stdout ${(r.stdout ?? '').slice(0, 800)}; stderr ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one answer line`).toBe(1);
  const out = obj(JSON.parse(lines[0]!) as JsonValue, `${what}: the answer`);
  expect(out['ok'], `${what}: the scenario is answered ok: ${show(out)}`).toBe(true);
  const replies = arr(out['replies'], `${what}: replies`).map((v, i) => obj(v, `${what}: replies[${i}]`));
  expect(replies.length, `${what}: one reply per call`).toBe(arr(sc['calls'], 'calls').length);
  return replies;
}

export const SIZE: [number, number] = [160, 90];
export const BASE_ROLE = 'divider';
export const OPTIONS = [
  { name: 'dark', label: 'Dark', role: 'ink' },
  { name: 'grey', label: 'Grey', role: 'muted' },
  { name: 'blue', label: 'Blue', role: 'focus' },
] as const;
export const CASE_AT: [number, number] = [40, 40];
export const SWATCH_AT: Record<string, [number, number]> = { divider: [102, 22], ink: [137, 22], muted: [102, 62], focus: [137, 62] };

function rect(id: string, box: [number, number, number, number], role: string, order: string): JsonObject {
  return { id, kind: 'rect@1', name: `Rect ${id}`, order, params: { box, paint: { fill: { role } } } };
}

export function caseDocument(cls: 'view' | 'document'): JsonObject {
  const swatch = (role: string, order: string): JsonObject => {
    const [x, y] = SWATCH_AT[role]!;
    return rect(`swatch-${role}`, [x - 12, y - 12, 25, 25], role, order);
  };
  const items = [
    { id: 'cam', kind: 'camera@1', name: 'Camera cam', order: 'a0', params: { projection: 'orthographic', target: [SIZE[0] / 2, SIZE[1] / 2, 0], view_width: SIZE[0] } },
    rect('back', [0, 0, SIZE[0], SIZE[1]], 'ground', 'a1'),
    rect('case', [10, 10, 60, 60], BASE_ROLE, 'a2'),
    swatch(BASE_ROLE, 'a3'),
    ...OPTIONS.map((o, i) => swatch(o.role, `a${4 + i}`)),
  ];
  return {
    format: 1, id: 'case-colors', profile: 'film', title: 'Case colors',
    description: 'A product case whose color a choice picks from a three-option variant set, beside a swatch of each role.',
    size: SIZE, camera: 'cam', transport: { span: '8s', frame_rate: [8, 1] },
    items: Object.fromEntries(items.map((i) => [String(i['id']), i as JsonObject])),
    variants: {
      color: {
        options: OPTIONS.map((o) => ({ name: o.name, label: o.label, patch: [{ op: 'set', path: 'items/case/params/paint/fill/role', value: o.role }] })),
      },
    },
    controls: { paint: { kind: 'choice', class: cls, label: 'Case color', role: 'radiogroup', variant: 'color' } },
  };
}

export const present = (at: number, document: JsonObject): JsonObject => ({ call: 'deep show', at, peer: YOU, doc: DOC, document, include: ['issues'] });
export const pick = (at: number, value: string): JsonObject => ({ call: 'input', at, panel: PANEL, event: { type: 'control', control: 'paint', value } });
export const view = (at: number): JsonObject => ({ call: 'view', at, panel: PANEL });
export const read = (at: number): JsonObject => ({ call: 'read', at, doc: DOC });
export const exportFilm = (at: number, out: string): JsonObject => ({ call: 'export', at, doc: DOC, out, video: { codec: 'png_seq' }, frame_rate: [8, 1] });

export interface Image { width: number; height: number; rgba: Uint8Array }

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

export function decodePng(file: Buffer): Image {
  expect(file.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), 'the file is a PNG').toBe(true);
  let p = 8; let width = 0; let height = 0; let depth = 0; let color = 0; let interlace = 0;
  const data: Buffer[] = [];
  while (p < file.length) {
    const len = file.readUInt32BE(p); const type = file.toString('latin1', p + 4, p + 8); const body = file.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; interlace = body[12]!; } else if (type === 'IDAT') data.push(body); else if (type === 'IEND') break;
    p += 12 + len;
  }
  expect([depth, interlace, color === 2 || color === 6], 'the PNG is 8-bit RGB or RGBA, not interlaced').toEqual([8, 0, true]);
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

export function evidencePicture(evidence: string, reply: JsonObject, what: string): Image {
  const snap = obj(reply['snapshot'], `${what}: snapshot`);
  const sha = str(snap['sha256'], `${what}: snapshot.sha256`);
  const path = join(evidence, sha.slice(0, 2), sha.slice(2));
  expect(existsSync(path), `${what}: the evidence store holds ${sha}`).toBe(true);
  return decodePng(readFileSync(path));
}

export function exportedFrames(out: string, what: string): Image[] {
  expect(existsSync(out), `${what}: the export wrote ${out}`).toBe(true);
  return readdirSync(out).filter((f) => f.toLowerCase().endsWith('.png')).sort().map((f) => decodePng(readFileSync(join(out, f))));
}

export function colorAt(img: Image, at: [number, number]): Rgb {
  const x = Math.floor((at[0] * img.width) / SIZE[0]);
  const y = Math.floor((at[1] * img.height) / SIZE[1]);
  const o = (y * img.width + x) * 4;
  return [img.rgba[o]!, img.rgba[o + 1]!, img.rgba[o + 2]!];
}

export const caseColor = (img: Image): Rgb => colorAt(img, CASE_AT);
export const swatchColor = (img: Image, role: string): Rgb => colorAt(img, SWATCH_AT[role]!);
export const sameColor = (a: Rgb, b: Rgb): boolean => a.every((v, i) => v === b[i]);
export const hex = (c: Rgb): string => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
