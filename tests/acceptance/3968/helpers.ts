import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import {
  FAILED, FILM_ROLES, type F32, type Image, type JsonObject, type JsonValue, Lcg, REPO, arr, blocked, decodePng, film3d, isObject, look3d, num, obj, objs,
  readF32, readNamed, sha256, shown, str, writeF32, writeJson,
} from '../464/helpers.ts';

export const AC = {
  1: 'AC1 #3968.f86c9261',
  2: 'AC2 #3968.f3d51778',
  3: 'AC3 #3968.03457e32',
  4: 'AC4 #3968.bd8dc5d7',
} as const;

export type Planted = 'transform_after_status_marks' | 'transform_reads_ambient_ocio';
export interface RunAs { planted?: Planted | undefined; backend?: 'noop'; env?: NodeJS.ProcessEnv }
export interface Scenario { out: string; calls: JsonObject[] }

export function deepGpu(bin: string, scenarios: Scenario[], as: RunAs = {}): JsonObject[][] {
  const args = ['run', ...(as.backend ? ['--backend', as.backend] : []), ...(as.planted ? ['--planted', as.planted] : [])];
  const label = `deep-gpu ${args.join(' ')}`;
  const r = spawnSync(bin, args, {
    cwd: REPO, env: as.env ?? process.env, input: `${scenarios.map((s) => JSON.stringify(s)).join('\n')}\n`,
    encoding: 'utf8', maxBuffer: 2 ** 30, timeout: 1_800_000, killSignal: 'SIGKILL',
  });
  if (r.error) throw r.error;
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  if (as.planted && r.status === 2) blocked(`${label} is refused, so the planted program ${as.planted} isn't built: ${lines.join(' ').slice(0, 500)}`);
  expect(r.status, `${label} exits 0; stdout: ${(r.stdout ?? '').slice(0, 800)}; stderr: ${(r.stderr ?? '').slice(-2000)}`).toBe(0);
  expect(lines.length, `${label} answers one line per scenario`).toBe(scenarios.length);
  return lines.map((line, k) => {
    const answer = obj(JSON.parse(line) as JsonValue, `${label}: line ${k + 1}`);
    expect(answer['ok'], `${label} accepts scenario ${k + 1}: ${shown(answer)}`).toBe(true);
    const replies = objs(answer['replies'], `${label}: replies`);
    expect(replies.length, `${label}: one reply per call`).toBe(scenarios[k]!.calls.length);
    return replies;
  });
}

export function answered(reply: JsonObject, what: string): JsonObject {
  if (reply['code'] === 'bad_input' || reply['code'] === 'unsupported_platform') blocked(`${what} isn't answered: ${shown(reply)}`);
  expect(reply['code'], `${what} is answered, not refused: ${shown(reply)}`).toBeUndefined();
  return reply;
}

export interface Drawn { hash: string; final: Image }
export function drawn(out: string, reply: JsonObject, what: string): Drawn {
  answered(reply, what);
  if (!Array.isArray(reply['frames'])) blocked(`${what} answers no frames: ${shown(reply)}`);
  const frame = objs(reply['frames'], `${what}: frames`).find((f) => f['frame'] === 0) ?? blocked(`${what} answers no frame 0`);
  if (frame['final'] === undefined) blocked(`${what}'s frame 0 has no final target`);
  return { hash: str(frame['pixel_hash'], `${what}: pixel_hash`), final: decodePng(readNamed(out, frame['final'], 'png', `${what}: final`)) };
}

export type Fn3 = (r: number, g: number, b: number) => [number, number, number];
export interface Cube { size: number; table: Float64Array; text: string }
export const header = (title: string, size: number): string => `TITLE "${title}"\nLUT_3D_SIZE ${size}\nDOMAIN_MIN 0.0 0.0 0.0\nDOMAIN_MAX 1.0 1.0 1.0\n`;
export function cube(size: number, f: Fn3, title: string): Cube {
  const table = new Float64Array(size ** 3 * 3);
  const rows: string[] = [];
  let at = 0;
  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        const cells = f(r / (size - 1), g / (size - 1), b / (size - 1)).map((v) => v.toFixed(6));
        rows.push(cells.join(' '));
        for (const c of cells) table[at++] = Number(c);
      }
    }
  }
  return { size, table, text: `${header(title, size)}${rows.join('\n')}\n` };
}

const RIPPLE = 2 * Math.PI * 4;
const wave = (u: number, p: number, v: number, q: number): number => Math.sin(RIPPLE * u + p) * Math.sin(RIPPLE * v + q);
export const LIFT: Fn3 = (r, g, b) => [
  0.012 + 0.97 * r + 0.01 * wave(r, 0.3, g, 1.1), 0.012 + 0.97 * g + 0.01 * wave(g, 0.7, b, 1.9), 0.012 + 0.97 * b + 0.01 * wave(b, 1.3, r, 0.5),
];
export const COOL: Fn3 = (r, g, b) => [
  0.02 + 0.9 * r + 0.01 * wave(g, 0.4, b, 1.7), 0.015 + 0.95 * g + 0.01 * wave(b, 0.9, r, 2.3), 0.01 + 0.98 * b + 0.008 * wave(r, 1.5, g, 0.2),
];
export const INVERT: Fn3 = (r, g, b) => [1 - r, 1 - g, 1 - b];

export function tetrahedral(c: Cube, rgb: readonly number[]): [number, number, number] {
  const n = c.size;
  const cell = rgb.map((v) => {
    const x = Math.min(Math.max(v, 0), 1) * (n - 1);
    const i = Math.min(Math.floor(x), n - 2);
    return [i, x - i] as const;
  });
  const [[i, r], [j, g], [k, b]] = cell as [readonly [number, number], readonly [number, number], readonly [number, number]];
  const corners: [number, number, number, number][] = r > g
    ? g > b ? [[1 - r, 0, 0, 0], [r - g, 1, 0, 0], [g - b, 1, 1, 0], [b, 1, 1, 1]]
      : r > b ? [[1 - r, 0, 0, 0], [r - b, 1, 0, 0], [b - g, 1, 0, 1], [g, 1, 1, 1]]
        : [[1 - b, 0, 0, 0], [b - r, 0, 0, 1], [r - g, 1, 0, 1], [g, 1, 1, 1]]
    : b > g ? [[1 - b, 0, 0, 0], [b - g, 0, 0, 1], [g - r, 0, 1, 1], [r, 1, 1, 1]]
      : b > r ? [[1 - g, 0, 0, 0], [g - b, 0, 1, 0], [b - r, 0, 1, 1], [r, 1, 1, 1]]
        : [[1 - g, 0, 0, 0], [g - r, 0, 1, 0], [r - b, 1, 1, 0], [b, 1, 1, 1]];
  const entry = (di: number, dj: number, dk: number, ch: number): number => c.table[(i + di + n * (j + dj + n * (k + dk))) * 3 + ch]!;
  return [0, 1, 2].map((ch) => corners.reduce((sum, [w, di, dj, dk]) => sum + w * entry(di, dj, dk, ch), 0)) as [number, number, number];
}

export interface Pinned { sha: string; path: string }
export function pin(dir: string, name: string, text: string): Pinned {
  const path = join(dir, name);
  writeFileSync(path, text);
  return { sha: sha256(text), path };
}
export const transform = (p: Pinned): JsonObject => ({ kind: 'cube_3d', asset: p.sha });
export const assets = (pinned: Pinned[]): JsonObject => Object.fromEntries(pinned.map((p) => [p.sha, p.path]));

export const SAMPLES: [number, number] = [40, 25];
export function samples(): Float32Array {
  const rng = new Lcg(3968);
  const rgba = new Float32Array(SAMPLES[0] * SAMPLES[1] * 4);
  for (let i = 0; i < SAMPLES[0] * SAMPLES[1]; i++) {
    for (let c = 0; c < 3; c++) rgba[i * 4 + c] = rng.next();
    rgba[i * 4 + 3] = 1;
  }
  return rgba;
}
export const tone = (input: string, p: Pinned, on: 'gpu' | 'cpu'): JsonObject =>
  ({ call: 'tone', tone_map: 'none', color_transform: transform(p), assets: assets([p]), on, input, size: [...SAMPLES] });
export function toned(out: string, reply: JsonObject, what: string): F32 {
  answered(reply, what);
  if (reply['output'] === undefined) blocked(`${what} answers no output: ${shown(reply)}`);
  return readF32(out, reply['output'], SAMPLES, what);
}

export const filmLook = (id: string, p?: Pinned): JsonObject => look3d(id, FILM_ROLES, p ? { color_transform: transform(p) } : {});
export const view = (doc: string, look: JsonObject, pinned: Pinned[], extra: JsonObject = {}): JsonObject =>
  ({ call: 'view3d', doc, look, size: [480, 360], targets: ['final'], capture: [0], assets: assets(pinned), ...extra });

type Box = [number, number, number, number];
function boxOf(v: JsonValue | undefined, what: string): Box {
  const a = arr(v, what);
  expect(a.length, `${what} is [x, y, w, h]`).toBe(4);
  return a.map((x, i) => num(x, `${what}[${i}]`)) as Box;
}
function wellInside([x, y, w, h]: Box, radius: number, px: number, py: number): boolean {
  const r = Math.min(radius, w / 2, h / 2);
  const dx = Math.abs(px + 0.5 - (x + w / 2)) - (w / 2 - r);
  const dy = Math.abs(py + 0.5 - (y + h / 2)) - (h / 2 - r);
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r <= -1;
}
export function protectedPixels(reply: JsonObject, what: string): [number, number][] {
  const status = reply['status'];
  if (!isObject(status)) blocked(`${what} reports no status`);
  const shapes: [Box, number][] = [
    ...objs(status['marks'], `${what}: status.marks`).map((m, i): [Box, number] => { const b = boxOf(m['bounds'], `${what}: mark ${i}'s bounds`); return [b, b[3] / 2]; }),
    ...objs(status['legend'], `${what}: status.legend`).map((e, i): [Box, number] => [boxOf(e['swatch'], `${what}: legend ${i}'s swatch`), 0]),
  ];
  const keys = new Set<number>();
  for (const [b, radius] of shapes) {
    for (let py = Math.floor(b[1]); py < Math.ceil(b[1] + b[3]); py++) {
      for (let px = Math.floor(b[0]); px < Math.ceil(b[0] + b[2]); px++) if (wellInside(b, radius, px, py)) keys.add(py * 100_000 + px);
    }
  }
  return [...keys].sort((a, b) => a - b).map((k) => [k % 100_000, Math.floor(k / 100_000)]);
}
const rgbaAt = (im: Image, x: number, y: number): number[] => [...im.rgba.subarray((y * im.width + x) * 4, (y * im.width + x) * 4 + 4)];
export const statusPixelHash = (im: Image, pixels: [number, number][]): string => sha256(Uint8Array.from(pixels.flatMap(([x, y]) => rgbaAt(im, x, y))));

export function statusUntouched(bin: string, dir: string, planted?: Planted): string[] {
  const lut = pin(dir, 'lift.cube', cube(33, LIFT, 'lift').text);
  const doc = writeJson(dir, 'film.json', film3d('film-status-3968', true));
  const call = (p?: Pinned): JsonObject => view(doc, filmLook('status-3968', p), [lut], { states: FAILED });
  const [[plain, graded]] = deepGpu(bin, [{ out: dir, calls: [call(), call(lut)] }], { planted }) as [[JsonObject, JsonObject]];
  const before = drawn(dir, plain, 'the bound film without the transform');
  const after = drawn(dir, graded, 'the bound film with the 33³ LUT');
  const pixels = protectedPixels(plain, 'the bound film without the transform');
  if (pixels.length === 0) blocked('the bound film draws no status mark or legend swatch to protect');
  const problems: string[] = [];
  if (after.hash === before.hash) problems.push('the 33³ LUT changes no pixel of the bound film, so the transform never runs in the frame');
  const [a, b] = [statusPixelHash(after.final, pixels), statusPixelHash(before.final, pixels)];
  if (a !== b) {
    const moved = pixels.filter(([x, y]) => rgbaAt(after.final, x, y).join() !== rgbaAt(before.final, x, y).join());
    const [x, y] = moved[0]!;
    problems.push(`status pixel hash ${a.slice(0, 12)} with the transform, ${b.slice(0, 12)} without: ${moved.length} of ${pixels.length} protected status pixels differ, first at (${x}, ${y}): ${rgbaAt(after.final, x, y).join(', ')} where the frame without the transform has ${rgbaAt(before.final, x, y).join(', ')}`);
  }
  return problems;
}

export function conflictingConfig(dir: string): string {
  const at = join(dir, 'ambient');
  mkdirSync(at, { recursive: true });
  writeFileSync(join(at, 'invert.cube'), cube(33, INVERT, 'invert').text);
  const config = [
    'ocio_profile_version: 2', 'name: conflicting-3968', 'roles:', '  default: inverted', '  scene_linear: inverted', '  color_picking: inverted',
    'displays:', '  sRGB:', '    - !<View> {name: Inverted, colorspace: inverted}', 'active_displays: [sRGB]', 'active_views: [Inverted]',
    'colorspaces:', '  - !<ColorSpace>', '    name: inverted', '    bitdepth: 32f', '    isdata: false',
    '    from_scene_reference: !<FileTransform> {src: invert.cube, interpolation: tetrahedral}', '',
  ].join('\n');
  writeFileSync(join(at, 'config.ocio'), config);
  return join(at, 'config.ocio');
}

function changedPixels(a: Image, b: Image): { n: number; first: string } {
  let n = 0;
  let first = '';
  for (let y = 0; y < a.height; y++) {
    for (let x = 0; x < a.width; x++) {
      if (rgbaAt(a, x, y).join() === rgbaAt(b, x, y).join()) continue;
      if (n++ === 0) first = `(${x}, ${y}): ${rgbaAt(a, x, y).join(', ')} where the run without OCIO has ${rgbaAt(b, x, y).join(', ')}`;
    }
  }
  return { n, first };
}

export function ambientIgnored(bin: string, dir: string, planted?: Planted): string[] {
  const lut = pin(dir, 'lift.cube', cube(33, LIFT, 'lift').text);
  const doc = writeJson(dir, 'film.json', film3d('film-ambient-3968', false));
  const input = writeF32(dir, 'samples.f32', samples());
  const config = conflictingConfig(dir);
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env['OCIO'];
  const pinnedCalls = [view(doc, filmLook('ambient-3968', lut), [lut]), tone(input, lut, 'gpu')];
  const [[film, samplesOut, bare]] = deepGpu(bin, [{ out: dir, calls: [...pinnedCalls, view(doc, filmLook('ambient-3968'), [lut])] }], { planted, env }) as [[JsonObject, JsonObject, JsonObject]];
  const [[filmSet, samplesSet]] = deepGpu(bin, [{ out: dir, calls: pinnedCalls }], { planted, env: { ...env, OCIO: config } }) as [[JsonObject, JsonObject]];
  const clean = drawn(dir, film, 'the film pinning the LUT, OCIO unset');
  const set = drawn(dir, filmSet, 'the film pinning the LUT, OCIO set');
  const problems: string[] = [];
  if (drawn(dir, bare, 'the film with no transform').hash === clean.hash) problems.push('the pinned LUT changes no pixel of the film, so the transform never runs');
  if (set.hash !== clean.hash) {
    const { n, first } = changedPixels(set.final, clean.final);
    problems.push(`${n} of ${clean.final.width * clean.final.height} pixels of the film change with OCIO set to a conflicting config, first at ${first}`);
  }
  const [s0, s1] = [toned(dir, samplesOut, 'the tone samples, OCIO unset'), toned(dir, samplesSet, 'the tone samples, OCIO set')];
  const moved = [...Array(SAMPLES[0] * SAMPLES[1]).keys()].filter((i) => [0, 1, 2, 3].some((c) => s0.rgba[i * 4 + c] !== s1.rgba[i * 4 + c]));
  if (moved.length > 0) problems.push(`${moved.length} of 1,000 tone samples change with OCIO set to a conflicting config, first sample ${moved[0]}`);
  return problems;
}
