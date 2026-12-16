import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants, copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type Point = [number, number];
export type Box = [number, number, number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const TIMEOUT = 1_800_000;

export const AC = {
  1: 'AC1 #1374.81addda7',
  2: 'AC2 #1374.6a9d8441',
  3: 'AC3 #1374.e26e1f86',
  4: 'AC4 #1374.b22dd4e8',
  5: 'AC5 #1374.afb27354',
  6: 'AC6 #1374.e879dc34',
  7: 'AC7 #1374.26e22626',
} as const;

export const show = (value: unknown, n = 1500): string => JSON.stringify(value)?.slice(0, n) ?? String(value);
const isObject = (value: JsonValue | undefined): value is JsonObject => typeof value === 'object' && value !== null && !Array.isArray(value);
export function obj(value: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(value), `${what} is an object, got ${show(value, 600)}`).toBe(true);
  return value as JsonObject;
}
export function arr(value: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(value), `${what} is an array, got ${show(value, 600)}`).toBe(true);
  return value as JsonValue[];
}
export function num(value: JsonValue | undefined, what: string): number {
  expect(typeof value === 'number' && Number.isFinite(value), `${what} is a finite number, got ${show(value)}`).toBe(true);
  return value as number;
}
export function str(value: JsonValue | undefined, what: string): string {
  expect(typeof value, `${what} is a string, got ${show(value, 600)}`).toBe('string');
  return value as string;
}
const numbers = (value: JsonValue | undefined, n: number, what: string): number[] => {
  const list = arr(value, what);
  expect(list.length, `${what} holds ${n} numbers`).toBe(n);
  return list.map((v, i) => num(v, `${what}[${i}]`));
};
export const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');
export function inconclusive(reason: string): never {
  return expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}

const BIN = process.platform === 'win32' ? 'deep-canvas-render.exe' : 'deep-canvas-render';
const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));
const executable = (path: string): boolean => { try { accessSync(path, constants.X_OK); return true; } catch { return false; } };
function cargoBuild(): string {
  const args = ['build', '--locked', '--bin', 'deep-canvas-render'];
  const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
  const run = spawnSync('cargo', args, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status === 0) return '';
  return `cargo ${args.join(' ')} failed:\n${(run.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Updating/.test(l)).join('\n').slice(-4000)}`;
}
export function useRender(): () => string {
  let dir = '';
  let path = '';
  let error = '';
  beforeAll(() => {
    const supplied = process.env['DEEP_BIN_DIR'];
    if (supplied !== undefined) {
      path = join(resolve(supplied), BIN);
      error = executable(path) ? '' : `DEEP_BIN_DIR holds no ${BIN} to run`;
      return;
    }
    dir = mkdtempSync(join(tmpdir(), 'deep-1374-bin-'));
    path = join(dir, BIN);
    error = cargoBuild();
    if (error === '') copyFileSync(join(targetDir(), 'debug', BIN), path);
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(error, 'the binary builds: deep-canvas-render').toBe('');
    return path;
  };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-1374-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export function answers(bin: string, command: string, inputs: JsonObject[]): JsonObject[] {
  const run = spawnSync(bin, [command], { cwd: REPO, input: `${inputs.map((i) => JSON.stringify(i)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: TIMEOUT, killSignal: 'SIGKILL' });
  if (run.error) throw Error(`deep-canvas-render ${command}: ${run.error.message}`);
  expect(run.status, `deep-canvas-render ${command} exits 0: ${(run.stderr ?? '').slice(0, 2000)}`).toBe(0);
  const out = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(out.length, `deep-canvas-render ${command}: one answer line per input line`).toBe(inputs.length);
  return out.map((l, i) => obj(JSON.parse(l) as JsonValue, `deep-canvas-render ${command}: answer ${i}`));
}
export function accepted(answer: JsonObject | undefined, what: string): JsonObject {
  expect(answer?.['ok'], `${what} is accepted, got ${show(answer, 2500)}`).toBe(true);
  return answer!;
}

const orderKey = (i: number): string => `${String.fromCharCode(97 + Math.floor(i / 10))}${i % 10}`;
export function doc(id: string, title: string, size: [number, number], items: JsonObject[]): JsonObject {
  return {
    format: 1, id, profile: 'figure', title, description: title, size,
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    items: Object.fromEntries(items.map((item, i) => [String(item['id']), { layer: 'main', order: orderKey(i), ...item }])),
  };
}
const polyline = (points: Point[]): string => points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x} ${y}`).join(' ');
export function line(id: string, name: string, points: Point[], role = 'muted'): JsonObject {
  return { id, kind: 'path@1', name, params: { d: polyline(points), paint: { stroke: { role, width: 1.5 } } } };
}
export function alongLabel(id: string, text: string, path: string, along: JsonObject = {}, face: JsonObject = {}): JsonObject {
  return { id, kind: 'label@1', name: text, params: { text, ...face, along: { path, ...along } } };
}
export const MONO_TEN_PX: JsonObject = { font: 'mono', font_size: 50 / 3 };
export function arc(center: Point, radius: number, fromDeg: number, toDeg: number, steps: number): Point[] {
  return Array.from({ length: steps + 1 }, (_, k) => {
    const a = ((fromDeg + ((toDeg - fromDeg) * k) / steps) * Math.PI) / 180;
    return [center[0] + radius * Math.cos(a), center[1] + radius * Math.sin(a)] as Point;
  });
}
export const pathLength = (points: Point[]): number => points.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - points[i]![0], p[1] - points[i]![1]), 0);

export interface Glyph { grapheme: number; copy: number; advance: number; center: Point; angle: number; box: Box }
export interface Row { id: string; state: 'placed' | 'folded'; reason: string | null; candidate: string | null; box: Box | null; glyphs: Glyph[] }
function glyphOf(value: JsonValue | undefined, what: string): Glyph {
  const g = obj(value, what);
  return {
    grapheme: num(g['grapheme'], `${what}.grapheme`), copy: num(g['copy'], `${what}.copy`), advance: num(g['advance'], `${what}.advance`),
    center: numbers(g['center'], 2, `${what}.center`) as Point, angle: num(g['angle'], `${what}.angle`), box: numbers(g['box'], 4, `${what}.box`) as Box,
  };
}
function rowOf(id: string, value: JsonValue | undefined): Row {
  const what = `labels.${id}`;
  const l = obj(value, what);
  const state = str(l['state'], `${what}.state`);
  expect(['placed', 'folded'], `${what}.state`).toContain(state);
  const placed = state === 'placed';
  return {
    id, state: state as Row['state'],
    reason: typeof l['reason'] === 'string' ? l['reason'] : null,
    candidate: typeof l['candidate'] === 'string' ? l['candidate'] : null,
    box: placed ? numbers(l['box'], 4, `${what}.box`) as Box : null,
    glyphs: placed ? arr(l['glyphs'], `${what}.glyphs`).map((g, k) => glyphOf(g, `${what}.glyphs[${k}]`)) : [],
  };
}
export function placements(bin: string, document: JsonObject, planted?: string): Record<string, Row> {
  const [answer] = answers(bin, 'labels', [{ doc: document, look: 'clean', path: [{ zoom: 1 }], ...(planted ? { planted } : {}) }]);
  accepted(answer, `labels${planted ? ` with planted ${planted}` : ''} on ${String(document['id'])}`);
  const steps = arr(answer!['steps'], 'labels: steps');
  expect(steps.length, 'labels: one step for the one stop').toBe(1);
  const labels = obj(obj(steps[0], 'labels: steps[0]')['labels'], 'labels: steps[0].labels');
  return Object.fromEntries(Object.entries(labels).map(([id, v]) => [id, rowOf(id, v)]));
}
export function rowIn(rows: Record<string, Row>, id: string): Row {
  expect(rows[id], `the labels answer holds ${id}; it holds ${Object.keys(rows).join(', ')}`).toBeDefined();
  return rows[id]!;
}
export const byGrapheme = (glyphs: Glyph[]): Glyph[] => [...glyphs].sort((a, b) => a.grapheme - b.grapheme);
export const copiesOf = (glyphs: Glyph[]): Glyph[][] => [...new Set(glyphs.map((g) => g.copy))].sort((a, b) => a - b).map((c) => byGrapheme(glyphs.filter((g) => g.copy === c)));
export const wrapDeg = (deg: number): number => { const d = ((deg % 360) + 360) % 360; return d > 180 ? d - 360 : d; };
export function turnsOf(glyphs: Glyph[]): number[] {
  const run = byGrapheme(glyphs);
  return run.slice(1).map((g, k) => Math.abs(wrapDeg(g.angle - run[k]!.angle)));
}
export const overlap = (a: Box, b: Box): boolean => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
export function unionOf(boxes: Box[]): Box {
  const x0 = Math.min(...boxes.map((b) => b[0])); const y0 = Math.min(...boxes.map((b) => b[1]));
  const x1 = Math.max(...boxes.map((b) => b[0] + b[2])); const y1 = Math.max(...boxes.map((b) => b[1] + b[3]));
  return [x0, y0, x1 - x0, y1 - y0];
}
export function failsNaming(failures: string[], name: string, planted: string): void {
  expect(failures.length, `the planted ${planted} fails the check`).toBeGreaterThan(0);
  expect(failures.join('\n'), `the planted ${planted}'s failure names ${name}`).toContain(name);
}

export interface Image { width: number; height: number; rgba: Uint8Array }
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
export function readPng(path: string): Image {
  const file = readFileSync(path);
  expect(file.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), `${path} is a PNG`).toBe(true);
  let at = 8; let width = 0; let height = 0; let depth = 0; let color = 0; let interlace = 0;
  const data: Buffer[] = [];
  while (at < file.length) {
    const length = file.readUInt32BE(at);
    const type = file.toString('latin1', at + 4, at + 8);
    const body = file.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; interlace = body[12]!; }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + length;
  }
  expect([depth, [2, 6].includes(color), interlace], `${path} is 8-bit RGB or RGBA, not interlaced`).toEqual([8, true, 0]);
  const channels = color === 6 ? 4 : 3;
  const stride = width * channels;
  const raw = inflateSync(Buffer.concat(data));
  const rgba = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const row = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? row[i - channels]! : 0; const b = previous[i]!; const c = i >= channels ? previous[i - channels]! : 0;
      const x = row[i]!;
      row[i] = (filter === 0 ? x : filter === 1 ? x + a : filter === 2 ? x + b : filter === 3 ? x + ((a + b) >> 1) : x + paeth(a, b, c)) & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      rgba[o] = row[x * channels]!; rgba[o + 1] = row[x * channels + 1]!; rgba[o + 2] = row[x * channels + 2]!; rgba[o + 3] = channels === 4 ? row[x * channels + 3]! : 255;
    }
    previous = row;
  }
  return { width, height, rgba };
}
const luminance = (im: Image, x: number, y: number): number => { const o = (y * im.width + x) * 4; return 0.2126 * im.rgba[o]! + 0.7152 * im.rgba[o + 1]! + 0.0722 * im.rgba[o + 2]!; };
export function inkedPixels(im: Image): number {
  const ground = luminance(im, 0, 0);
  let n = 0;
  for (let y = 0; y < im.height; y++) for (let x = 0; x < im.width; x++) if (Math.abs(luminance(im, x, y) - ground) > 8) n++;
  return n;
}
export function inkRunsAbove(im: Image, rowsAbove: number): { runs: [number, number][]; gaps: number[] } {
  const ground = luminance(im, 0, 0);
  let strongest = 0;
  for (let y = 0; y < rowsAbove; y++) for (let x = 0; x < im.width; x++) strongest = Math.max(strongest, Math.abs(luminance(im, x, y) - ground));
  const inked = Array.from({ length: im.width }, (_, x) => {
    for (let y = 0; y < rowsAbove; y++) if (strongest > 0 && Math.abs(luminance(im, x, y) - ground) >= strongest / 2) return true;
    return false;
  });
  const runs: [number, number][] = [];
  let start = -1;
  inked.forEach((ink, x) => {
    if (ink && start < 0) start = x;
    if (!ink && start >= 0) { runs.push([start, x]); start = -1; }
  });
  if (start >= 0) runs.push([start, inked.length]);
  return { runs, gaps: runs.slice(1).map((r, k) => r[0] - runs[k]![1]) };
}
