import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const TIMEOUT = 1_800_000;

export const AC = {
  1: '#1370.8a1cda60',
  2: '#1370.9234f15a',
  3: '#1370.35d88640',
  4: '#1370.83af15ef',
  5: '#1370.7df492ea',
  6: '#1370.7e67e03c',
  7: '#1370.252f2c74',
} as const;

export function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
const show = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 1500) ?? 'undefined';
export function obj(value: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(value), `${what} is an object, got ${show(value)}`).toBe(true);
  return value as JsonObject;
}
export function arr(value: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(value), `${what} is an array, got ${show(value)}`).toBe(true);
  return value as JsonValue[];
}
export function num(value: JsonValue | undefined, what: string): number {
  expect(typeof value === 'number' && Number.isFinite(value), `${what} is a finite number, got ${show(value)}`).toBe(true);
  return value as number;
}
export function str(value: JsonValue | undefined, what: string): string {
  expect(typeof value, `${what} is a string, got ${show(value)}`).toBe('string');
  return value as string;
}
export const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

const BIN = 'deep-canvas-render';
const exe = process.platform === 'win32' ? `${BIN}.exe` : BIN;
const CARGO_ENV: NodeJS.ProcessEnv = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
const targetDir = (): string => process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target');

function cargoBuild(): string {
  const args = ['build', '--locked', '--bin', BIN];
  const run = spawnSync('cargo', args, { cwd: REPO, env: CARGO_ENV, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status === 0) return '';
  return `cargo ${args.join(' ')} failed:\n${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download|Updating/.test(l)).join('\n').slice(0, 4000)}`;
}

export function useRender(): () => string {
  let dir = ''; let error = ''; let path = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-1370-bin-'));
    error = cargoBuild();
    if (error === '') { path = join(dir, exe); copyFileSync(join(targetDir(), 'debug', exe), path); }
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => { expect(error, `the binary builds: ${BIN}`).toBe(''); return path; };
}

export function useTemp(prefix: string): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), `deep-1370-${prefix}-`)); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export function lines(bin: string, subcommand: string, inputs: JsonValue[]): JsonValue[] {
  const text = inputs.map((v) => JSON.stringify(v)).join('\n');
  const run = spawnSync(bin, [subcommand], { cwd: REPO, input: `${text}\n`, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: TIMEOUT, killSignal: 'SIGKILL' });
  if (run.error) throw Error(`${BIN} ${subcommand}: ${run.error.message}`);
  expect(run.status, `${BIN} ${subcommand} exits 0: ${run.stderr.slice(0, 2000)}`).toBe(0);
  const out = run.stdout.split('\n').filter((l) => l !== '');
  expect(out.length, `${BIN} ${subcommand}: one output line per input line`).toBe(inputs.length);
  return out.map((l) => JSON.parse(l) as JsonValue);
}

export interface Issue { code: string; severity: string; ids: string[]; path: string }
export interface Checked { issues: Issue[]; errors: Issue[]; raw: JsonObject }
export function checked(value: JsonValue | undefined, what: string): Checked {
  const raw = obj(value, what);
  const issues = arr(raw['issues'] ?? [], `${what}: issues`).map((v, i) => {
    const o = obj(v, `${what}: issues[${i}]`);
    return { code: str(o['code'], `${what}: issues[${i}].code`), severity: String(o['severity']), ids: arr(o['ids'] ?? [], 'ids').map(String), path: String(o['path'] ?? '') };
  });
  return { issues, errors: issues.filter((i) => i.severity === 'error'), raw };
}
export const shownIssues = (c: Checked): string => JSON.stringify(c.issues.map((i) => ({ code: i.code, severity: i.severity, ids: i.ids, path: i.path }))).slice(0, 1500);

export function checkOf(bin: string, doc: JsonObject): Checked {
  return checked(lines(bin, 'check', [{ doc, look: LOOK }])[0], 'check');
}
export function passes(bin: string, doc: JsonObject, what: string): Checked {
  const c = checkOf(bin, doc);
  expect(c.errors.map((e) => `${e.code} ${e.ids.join(',')}`), `${what} passes the check: ${shownIssues(c)}`).toEqual([]);
  return c;
}

export interface ClassedRow { role: string; klass: JsonValue | undefined }
export function classedRows(bin: string, doc: JsonObject, set: string): Record<string, ClassedRow> {
  const a = obj(lines(bin, 'geometry', [{ doc, item: set, t: 0, look: LOOK }])[0], `geometry ${set}`);
  expect(a['ok'], `geometry ${set} answers: ${show(a)}`).toBe(true);
  const rows = obj(a['rows'], `geometry ${set}: rows`);
  return Object.fromEntries(Object.entries(rows).map(([key, v]) => {
    const r = obj(v, `${set}: rows.${key}`);
    return [key, { role: str(r['role'], `${set}: rows.${key}.role`), klass: r['class'] }];
  }));
}

export interface KeyEntry { id: string; role: string; box: [number, number, number, number] }
export function evaluatedBreaks(bin: string, doc: JsonObject, scale: string): number[] {
  const a = obj(lines(bin, 'geometry', [{ doc, item: scale, t: 0, look: LOOK }])[0], `geometry ${scale}`);
  expect(a['ok'], `geometry ${scale} answers: ${show(a)}`).toBe(true);
  return arr(a['breaks'], `geometry ${scale}: breaks`).map((b) => num(b, `${scale}: breaks`));
}

export function keyOf(bin: string, doc: JsonObject, scale: string): KeyEntry[] {
  const a = obj(lines(bin, 'geometry', [{ doc, item: scale, t: 0, look: LOOK }])[0], `geometry ${scale}`);
  expect(a['ok'], `geometry ${scale} answers: ${show(a)}`).toBe(true);
  return arr(a['key'], `geometry ${scale}: key`).map((v, i) => {
    const e = obj(v, `${scale}: key[${i}]`);
    const box = arr(e['box'], `${scale}: key[${i}].box`).map((n) => num(n, `${scale}: key[${i}].box`));
    expect(box.length, `${scale}: key[${i}].box is [x, y, w, h]`).toBe(4);
    return { id: str(e['id'], `${scale}: key[${i}].id`), role: str(e['role'], `${scale}: key[${i}].role`), box: box as [number, number, number, number] };
  });
}

export interface Recount { set: string; rows: number; counts: number[]; missing: number }
export function recountOf(c: Checked, scale: string): Recount {
  const r = obj(obj(c.raw['classes'], 'check: classes')[scale], `check: classes.${scale}`);
  return {
    set: str(r['set'], `classes.${scale}.set`), rows: num(r['rows'], `classes.${scale}.rows`),
    counts: arr(r['counts'], `classes.${scale}.counts`).map((n) => num(n, `classes.${scale}.counts`)), missing: num(r['missing'], `classes.${scale}.missing`),
  };
}

export interface Drawn { out: string; answer: JsonObject }
export function rasterOf(bin: string, doc: JsonObject, dir: string, name: string): Drawn {
  const out = join(dir, `${name}.png`);
  const answer = obj(lines(bin, 'raster', [{ out, doc, look: LOOK, t: 0 }])[0], `raster ${name}`);
  expect(answer['ok'], `raster ${name} draws: ${show(answer)}`).toBe(true);
  return { out, answer };
}
export function shownText(answer: JsonObject, id: string, what: string): string {
  const texts = obj(answer['texts'], `${what}: texts`);
  return str(obj(texts[id], `${what}: texts["${id}"]`)['shown'], `${what}: texts["${id}"].shown`);
}

export type Rgb = [number, number, number];
export const ROLES: Record<string, Rgb> = {
  c1: [217, 243, 255], c2: [148, 204, 244], c3: [82, 159, 222], c4: [38, 111, 192], c5: [21, 64, 151],
  nodata: [30, 30, 30],
  m00: [235, 235, 235], m01: [251, 183, 172], m02: [255, 127, 108],
  m10: [132, 176, 217], m11: [155, 130, 158], m12: [163, 81, 102],
  m20: [0, 115, 193], m21: [68, 76, 137], m22: [80, 34, 85],
};
export const LOOK: JsonObject = { light: { ground: [255, 255, 255], ink: [0, 0, 0], muted: [90, 90, 90], ...ROLES } };
export const MATRIX_ROLES = [['m00', 'm01', 'm02'], ['m10', 'm11', 'm12'], ['m20', 'm21', 'm22']];
export const MISSING: JsonObject = { role: 'nodata', label: 'No data' };

function packed(values: number[], dtype: 'f32' | 'f64'): string {
  const width = dtype === 'f64' ? 8 : 4;
  const b = Buffer.alloc(values.length * width);
  values.forEach((v, i) => (dtype === 'f64' ? b.writeDoubleLE(v, i * 8) : b.writeFloatLE(v, i * 4)));
  return b.toString('base64');
}
export const f64Column = (values: number[], extra: JsonObject = {}): JsonObject => ({ dtype: 'f64', len: values.length, data: packed(values, 'f64'), ...extra });
export const f32Column = (values: number[]): JsonObject => ({ dtype: 'f32', len: values.length, data: packed(values, 'f32') });
export const strColumn = (values: string[]): JsonObject => ({ dtype: 'str', len: values.length, data: values });

export const item = (id: string, kind: string, order: string, params: JsonObject, extra: JsonObject = {}): JsonObject =>
  ({ id, kind, layer: 'main', name: id, order, params, ...extra });

export function document(id: string, title: string, size: [number, number], items: JsonObject[]): JsonObject {
  return {
    format: 1, id, profile: 'figure', title, description: `${title}, for the #1370 acceptance tests.`, size,
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } }, transport: { span: '1s' },
    items: Object.fromEntries(items.map((i) => [str(i['id'], 'item id'), i])),
  };
}

export const CELL = { left: 10, top: 10, size: 40, pitch: 50 } as const;
export const cellCenter = (i: number): [number, number] => [CELL.left + i * CELL.pitch + CELL.size / 2, CELL.top + CELL.size / 2];
const cellX = (n: number): number[] => Array.from({ length: n }, (_, i) => CELL.left + i * CELL.pitch);
export const KEY_AT: JsonObject = { pos: [10, 70, 0] };

export const BREAKS = [50, 150, 300, 600];
export const CLASS_ROLES = ['c1', 'c2', 'c3', 'c4', 'c5'];

export function classesScale(closed: 'left' | 'right', extra: JsonObject = {}): JsonObject {
  return item('cls', 'scale@1', 'a0', { type: 'classes', breaks: BREAKS, closed, roles: CLASS_ROLES, missing: MISSING, ...extra }, { at: KEY_AT });
}

export function cells(scale: string, keys: string[], values: number[], unit: string | null): JsonObject {
  const xs = cellX(keys.length);
  return item('map', 'marks@1', 'b0', {
    mark: 'rect', n: keys.length, key: 'key',
    columns: { key: strColumn(keys), x: f32Column(xs), x2: f32Column(xs.map((x) => x + CELL.size)), v: f64Column(values, unit === null ? {} : { unit }) },
    encode: { x: { column: 'x' }, x2: { column: 'x2' }, y: CELL.top, y2: CELL.top + CELL.size, role: { column: 'v', scale } },
  });
}

export function classedDoc(closed: 'left' | 'right', keys: string[], values: number[], scaleExtra: JsonObject = {}): JsonObject {
  return document(`classes-1370-${closed}`, 'A classed map of people per cell', [520, 260], [classesScale(closed, scaleExtra), cells('cls', keys, values, 'people')]);
}

export function computedDoc(type: 'quantile' | 'natural', values: number[]): JsonObject {
  const keys = values.map((_, i) => `r${i + 1}`);
  return document(`${type}-1370`, `A map classed by ${type} breaks`, [520, 260], [
    item('cls', 'scale@1', 'a0', { type, k: 3, roles: ['c1', 'c2', 'c3'], missing: MISSING }, { at: KEY_AT }),
    cells('cls', keys, values, 'people'),
  ]);
}

export function matrixDoc(keys: string[], xs: number[], ys: number[]): JsonObject {
  const left = cellX(keys.length);
  return document('matrix-1370', 'A two-variable color matrix map', [520, 300], [
    item('bi', 'scale@1', 'a0', { type: 'matrix', x: { breaks: [10, 20] }, y: { breaks: [1, 2] }, roles: MATRIX_ROLES, missing: MISSING }, { at: KEY_AT }),
    item('map', 'marks@1', 'b0', {
      mark: 'rect', n: keys.length, key: 'key',
      columns: { key: strColumn(keys), x: f32Column(left), x2: f32Column(left.map((x) => x + CELL.size)), income: f64Column(xs, { unit: 'k$' }), age: f64Column(ys, { unit: 'decades' }) },
      encode: { x: { column: 'x' }, x2: { column: 'x2' }, y: CELL.top, y2: CELL.top + CELL.size, role: { x: 'income', y: 'age', scale: 'bi' } },
    }),
  ]);
}

export interface Image { width: number; height: number; rgba: Uint8Array }
const paeth = (a: number, b: number, c: number): number => {
  const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};
export function readPng(path: string): Image {
  const file = readFileSync(path);
  let width = 0; let height = 0; let color = 0; let depth = 0; let interlace = 0;
  const data: Buffer[] = [];
  for (let at = 8; at < file.length;) {
    const length = file.readUInt32BE(at);
    const type = file.toString('latin1', at + 4, at + 8);
    const body = file.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; interlace = body[12]!; }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + length;
  }
  if (depth !== 8 || (color !== 2 && color !== 6) || interlace !== 0) throw Error(`PNG is depth ${depth}, color type ${color}, interlace ${interlace}; the reader takes 8-bit RGB/RGBA, no interlace`);
  const channels = color === 6 ? 4 : 3;
  const stride = width * channels;
  const raw = inflateSync(Buffer.concat(data));
  const rgba = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels]! : 0; const b = previous[i]!; const c = i >= channels ? previous[i - channels]! : 0;
      const x = line[i]!;
      const v = filter === 0 ? x : filter === 1 ? x + a : filter === 2 ? x + b : filter === 3 ? x + ((a + b) >> 1) : filter === 4 ? x + paeth(a, b, c) : NaN;
      if (Number.isNaN(v)) throw Error(`PNG filter ${filter}`);
      line[i] = v & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      rgba[o] = line[x * channels]!; rgba[o + 1] = line[x * channels + 1]!; rgba[o + 2] = line[x * channels + 2]!;
      rgba[o + 3] = channels === 4 ? line[x * channels + 3]! : 255;
    }
    previous = line;
  }
  return { width, height, rgba };
}
export function pixel(image: Image, x: number, y: number): Rgb {
  const o = (Math.floor(y) * image.width + Math.floor(x)) * 4;
  return [image.rgba[o]!, image.rgba[o + 1]!, image.rgba[o + 2]!];
}
export const same = (a: Rgb, b: Rgb): boolean => a.every((v, i) => v === b[i]);
export const boxCenter = (b: [number, number, number, number]): [number, number] => [b[0] + b[2] / 2, b[1] + b[3] / 2];
export function expectDrawnIn(image: Image, at: [number, number], role: string, what: string): void {
  const got = pixel(image, at[0], at[1]);
  const want = ROLES[role]!;
  expect(same(got, want), `${what} is drawn in ${role} ${want.join(' ')}: ${got.join(' ')}`).toBe(true);
}
