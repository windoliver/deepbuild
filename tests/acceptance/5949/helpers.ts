import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, expect } from 'vitest';
import { REPO, TIMEOUT, arr, obj, readPng, sha256, show, str, type Image, type JsonObject, type JsonValue, type Point } from '../1374/helpers.ts';

export { TIMEOUT, inconclusive, useDir, type Image, type JsonObject, type Point } from '../1374/helpers.ts';

export const AC = { 1: 'AC1 #5949.bade693d', 2: 'AC2 #5949.dc68d1ae' } as const;

export const PAGE: Point = [640, 400];
const CENTER: Point = [320, 200];
const TARGET: Point = [170, 105];
const ZOOM = 2;
const WITHIN_PX = 0.5;

type Rgb = [number, number, number];
export const KINDS = ['marks@1', 'axis@1', 'series@1', 'text@1'] as const;
export type Kind = (typeof KINDS)[number];
type Inked = Kind | 'rect@1';
const INKS: Record<Inked, { role: string; rgb: Rgb }> = {
  'marks@1': { role: 'points_red', rgb: [255, 0, 0] },
  'axis@1': { role: 'axis_blue', rgb: [0, 0, 255] },
  'series@1': { role: 'series_green', rgb: [0, 255, 0] },
  'text@1': { role: 'text_black', rgb: [0, 0, 0] },
  'rect@1': { role: 'rect_yellow', rgb: [255, 255, 0] },
};
const GROUND = 255;

const hex = (rgb: Rgb): string => `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
export function look(): JsonObject {
  const clean = obj(JSON.parse(readFileSync(join(REPO, 'crates/deep-canvas-marks/looks/clean.json'), 'utf8')) as JsonValue, 'the clean look');
  const inks = Object.values(INKS);
  return {
    ...clean,
    palette: { ...obj(clean['palette'], 'palette'), ...Object.fromEntries(inks.map((i) => [i.role, hex(i.rgb)])) },
    roles: { ...obj(clean['roles'], 'roles'), ...Object.fromEntries(inks.map((i) => [i.role, i.role])) },
  };
}

function column(dtype: 'f64' | 'i64', values: number[]): JsonObject {
  const bytes = Buffer.alloc(values.length * 8);
  values.forEach((v, i) => (dtype === 'f64' ? bytes.writeDoubleLE(v, i * 8) : bytes.writeBigInt64LE(BigInt(v), i * 8)));
  return { dtype, len: values.length, data: bytes.toString('base64') };
}
const scale = (range: Point): JsonObject => ({ type: 'linear', domain: [0, 5], range, nice: false });
const fill = (kind: Inked): JsonObject => ({ fill: { role: INKS[kind].role } });
const item = (id: string, kind: string, params: JsonObject, pos: Point = [0, 0]): [string, JsonObject] => [id, { id, kind, name: id, params, at: { pos: [...pos, 0] } }];

const VALUES = [0, 1.25, 2.5, 3.75, 5];
const SERIES_AT = [0, 83, 103, 143, 163, 241];
const SERIES_VALUES = [0, 0, 1, 1, 0, 0];
const SERIES_WINDOW = [0, 280];
const AXIS_Y = 176.875;
const TEXT_AT: Point = [252, 60.5];

export interface Camera { target: Point; view_width: number }
export const WHOLE_PAGE: Camera = { target: CENTER, view_width: PAGE[0] };
export const HALF_PAGE: Camera = { target: TARGET, view_width: PAGE[0] / ZOOM };

function page(id: string, items: [string, JsonObject][], camera: Camera | null): JsonObject {
  const seen: [string, JsonObject][] = camera ? [...items, item('cam', 'camera@1', { projection: 'orthographic', target: [...camera.target, 0], view_width: camera.view_width })] : items;
  return {
    format: 1, id, profile: 'figure', title: id, description: id, size: PAGE, ...(camera ? { camera: 'cam' } : {}),
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    items: Object.fromEntries(seen.map(([key, value], i) => [key, { ...value, layer: 'main', order: `a${i}` }])),
  };
}
const box = (): [string, JsonObject] => item('box', 'rect@1', { box: [20, 120, 60, 40], paint: fill('rect@1') });
export const landedAt = (p: Point): Point => [CENTER[0] + ZOOM * (p[0] - TARGET[0]), CENTER[1] + ZOOM * (p[1] - TARGET[1])];
export function chart(camera: Camera, place: (pos: Point) => Point = (pos) => pos): JsonObject {
  const origin = place([0, 0]);
  return page('chart', [
    item('across', 'scale@1', scale([110, 230])),
    item('up', 'scale@1', scale([165, 45])),
    item('axis', 'axis@1', { scale: 'across', side: 'bottom', at: AXIS_Y, role: INKS['axis@1'].role }, origin),
    item('points', 'marks@1', {
      mark: 'point', n: VALUES.length, columns: { x: column('f64', VALUES), y: column('f64', VALUES) },
      encode: { x: { column: 'x', scale: 'across' }, y: { column: 'y', scale: 'up' }, size: 12 }, paint: fill('marks@1'),
    }, origin),
    item('line', 'series@1', {
      t: column('i64', SERIES_AT), v: column('f64', SERIES_VALUES), window: SERIES_WINDOW, marks: ['line'], box: [20, 30, 70, 50], role: INKS['series@1'].role,
    }, origin),
    item('words', 'text@1', { text: 'LH', size: 40, paint: fill('text@1') }, place(TEXT_AT)),
    box(),
  ], camera);
}
export const pageWithNoneOfTheKinds = (): JsonObject => page('control', [box(), item('disc', 'circle@1', { center: [300.3, 200.7], r: 41.3, paint: fill('marks@1') })], null);

export function useGpu(): () => string {
  let dir = '';
  let path = '';
  let error = '';
  beforeAll(() => {
    const supplied = process.env['DEEP_BIN_DIR'];
    if (supplied !== undefined) { path = join(resolve(supplied), 'deep-gpu'); return; }
    const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
    const run = spawnSync('cargo', ['build', '--locked', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu'], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    if (run.status !== 0) { error = run.error?.message ?? (run.stderr ?? '').slice(-4000); return; }
    const target = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
    dir = mkdtempSync(join(tmpdir(), 'deep-5949-bin-'));
    path = join(dir, 'deep-gpu');
    copyFileSync(join(target, 'debug', 'deep-gpu'), path);
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => {
    expect(error, 'deep-gpu builds').toBe('');
    return path;
  };
}

function answered(bin: string, out: string, call: JsonObject): JsonObject {
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify({ out, calls: [call] })}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const said = `${(run.stdout ?? '').slice(0, 3000)} ${(run.stderr ?? '').slice(-3000)}`;
  expect(run.status, `deep-gpu run exits 0: ${said}`).toBe(0);
  const answer = obj(JSON.parse((run.stdout ?? '').trim().split('\n').at(-1)!) as JsonValue, 'the answer');
  expect(answer['ok'], `deep-gpu ran the call: ${said}`).toBe(true);
  const reply = obj(arr(answer['replies'], 'replies')[0], 'the reply');
  expect(reply['code'], `the call was answered, not refused: ${show(reply)}`).toBeUndefined();
  return reply;
}
function picture(out: string, drawn: JsonObject): Image {
  const image = readPng(join(out, `${str(drawn['final'], `the captured frame of ${show(drawn)}`)}.png`));
  expect([image.width, image.height], 'the frame is the page, a pixel a unit').toEqual(PAGE);
  return image;
}
export type Draw = (bin: string, out: string, document: JsonObject) => Image;
export const film2d: Draw = (bin, out, document) => {
  const reply = answered(bin, out, { call: 'film2d', doc: document, look: look(), fps: 60, frames: 1, capture: [0] });
  return picture(out, obj(arr(reply['frames'], 'frames')[0], 'frame 0'));
};
export const live: Draw = (bin, out, document) => {
  const { id: _id, layers: _layers, items, ...rest } = document;
  const unlayered = Object.entries(obj(items, 'items')).map(([id, value]) => { const { layer: _layer, ...own } = obj(value, id); return [id, own] as const; });
  const path = join(out, `${sha256(Buffer.from(JSON.stringify(document)))}.json`);
  writeFileSync(path, JSON.stringify({ ...rest, items: Object.fromEntries(unlayered) }));
  const reply = answered(bin, out, { call: 'live', look: look(), fps: 60, frames: 1, capture: [1], sessions: [{ session: 'view', writer: 'agent:a', doc: path, size: PAGE }] });
  const views = arr(obj(arr(reply['frames'], 'frames')[0], 'frame 1')['views'], 'views').map((v) => obj(v, 'a view'));
  const view = views.find((v) => v['session'] === 'view');
  expect(view?.['drawn'], `the live view drew the document: ${show(reply)}`).toBe(true);
  return picture(out, view!);
};
export const pixelHash = (image: Image): string => sha256(Buffer.from(image.rgba));

interface Pixel { x: number; y: number; ink: number }
function inkOf(image: Image): Record<Inked, Pixel[]> {
  const names = Object.keys(INKS) as Inked[];
  const directions = names.map((n) => { const d = INKS[n].rgb.map((v) => GROUND - v); const length = Math.hypot(...d); return d.map((v) => v / length); });
  const found = Object.fromEntries(names.map((n) => [n, [] as Pixel[]])) as Record<Inked, Pixel[]>;
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      const at = (y * image.width + x) * 4;
      const taken = [0, 1, 2].map((c) => GROUND - image.rgba[at + c]!);
      const ink = Math.max(...taken) / GROUND;
      if (ink < 0.02) continue;
      const likeness = directions.map((d) => d.reduce((sum, v, c) => sum + v * taken[c]!, 0));
      found[names[likeness.indexOf(Math.max(...likeness))]!].push({ x, y, ink });
    }
  }
  return found;
}
function islands(pixels: Pixel[]): Pixel[][] {
  const left = new Map(pixels.map((p) => [p.y * PAGE[0] + p.x, p]));
  const out: Pixel[][] = [];
  for (const start of pixels) {
    if (!left.delete(start.y * PAGE[0] + start.x)) continue;
    const island = [start];
    for (let i = 0; i < island.length; i++) {
      for (const [dx, dy] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]] as const) {
        const key = (island[i]!.y + dy) * PAGE[0] + island[i]!.x + dx;
        const next = left.get(key);
        if (next && Math.abs(next.x - island[i]!.x) <= 1) { left.delete(key); island.push(next); }
      }
    }
    out.push(island);
  }
  return out;
}

export interface Part { kind: Inked; name: string; center: Point; sizes: Record<string, number> }
const sumOf = (values: number[]): number => values.reduce((a, b) => a + b, 0);
const median = (values: number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;
function spanOf(pixels: Pixel[], axis: 'x' | 'y'): { center: number; length: number } {
  const total = sumOf(pixels.map((p) => p.ink));
  const center = sumOf(pixels.map((p) => p.ink * (p[axis] + 0.5))) / total;
  const variance = sumOf(pixels.map((p) => p.ink * (p[axis] + 0.5 - center) ** 2)) / total;
  return { center, length: Math.sqrt(Math.max(0, 12 * variance)) };
}
function thicknessOf(pixels: Pixel[]): number {
  const columns = new Map<number, number>();
  for (const p of pixels) columns.set(p.x, (columns.get(p.x) ?? 0) + p.ink);
  return median([...columns.values()]);
}
function part(kind: Inked, name: string, pixels: Pixel[], stroked = false): Part {
  const [x, y] = [spanOf(pixels, 'x'), spanOf(pixels, 'y')];
  return { kind, name, center: [x.center, y.center], sizes: { width: x.length, height: y.length, ...(stroked ? { thickness: thicknessOf(pixels) } : {}) } };
}
const meanOf = (values: number[]): number => sumOf(values) / values.length;
function labelParts(digits: Pixel[][]): Part[] {
  if (digits.length === 0) return [];
  const read = digits.map((digit) => part('axis@1', '', digit)).sort((a, b) => a.center[0] - b.center[0]);
  const size = (name: 'width' | 'height'): number => meanOf(read.map((r) => r.sizes[name]!));
  const center: Point = [meanOf(read.map((r) => r.center[0])), meanOf(read.map((r) => r.center[1]))];
  return [
    ...read.map((r, i) => ({ ...r, name: `label ${i + 1}`, sizes: {} })),
    { kind: 'axis@1', name: 'labels on average', center, sizes: { width: size('width'), height: size('height') } },
  ];
}
export function partsOf(image: Image): Part[] {
  const ink = inkOf(image);
  const [line = [], ...labels] = islands(ink['axis@1']).sort((a, b) => b.length - a.length);
  const points = islands(ink['marks@1']).map((p) => part('marks@1', '', p)).sort((a, b) => a.center[0] - b.center[0]);
  const whole = (kind: Inked, name: string, pixels: Pixel[], stroked = false): Part[] => (pixels.length > 0 ? [part(kind, name, pixels, stroked)] : []);
  return [
    ...points.map((p, i) => ({ ...p, name: `point ${i + 1}` })),
    ...whole('axis@1', 'line and ticks', line, true), ...labelParts(labels),
    ...whole('series@1', 'line', ink['series@1'], true), ...whole('text@1', 'glyphs', ink['text@1']), ...whole('rect@1', 'box', ink['rect@1']),
  ];
}

const px = (v: number): string => v.toFixed(2);
export function offTwiceAboutTheTarget(seen: Part[], whole: Part[]): string[] {
  const failures: string[] = [];
  for (const one of whole) {
    const what = `${one.kind} ${one.name}`;
    const two = seen.find((p) => p.kind === one.kind && p.name === one.name);
    if (!two) { failures.push(`${what}: not in the zoomed picture`); continue; }
    const landed = landedAt(one.center);
    if (landed.some((v, c) => Math.abs(two.center[c]! - v) > WITHIN_PX)) {
      failures.push(`${what}: centered at (${two.center.map(px).join(', ')}) px, twice its distance from the target is (${landed.map(px).join(', ')})`);
    }
    for (const [name, size] of Object.entries(one.sizes)) {
      if (Math.abs(two.sizes[name]! - ZOOM * size) > WITHIN_PX) failures.push(`${what}: ${name} ${px(two.sizes[name]!)} px, twice its size is ${px(ZOOM * size)}`);
    }
  }
  const extra = seen.filter((p) => !whole.some((w) => w.kind === p.kind && w.name === p.name));
  return [...failures, ...extra.map((p) => `${p.kind} ${p.name}: in the zoomed picture only`)];
}
