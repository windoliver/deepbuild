import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target');
export const binaryPath = (name: string): string => join(TARGET, 'debug', name);
export const TEXT_RENDER = binaryPath('deep-text-render');
export const CANVAS_RENDER = binaryPath('deep-canvas-render');
export const PAGE_BYTES = 1_048_576;
export const UPLOAD_CAP = 65_536;

export function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function obj(value: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(value), `SURFACE MISSING: ${what} is an object, got ${JSON.stringify(value)?.slice(0, 400)}`).toBe(true);
  return value as JsonObject;
}

export function arr(value: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(value), `SURFACE MISSING: ${what} is an array, got ${JSON.stringify(value)?.slice(0, 400)}`).toBe(true);
  return value as JsonValue[];
}

export function num(value: JsonValue | undefined, what: string): number {
  expect(typeof value === 'number' && Number.isFinite(value), `SURFACE MISSING: ${what} is a number, got ${JSON.stringify(value)?.slice(0, 200)}`).toBe(true);
  return value as number;
}

export function requireMacos(): void {
  if (process.platform !== 'darwin') expect.fail(`INCONCLUSIVE: GPUI's offscreen Metal renderer is macOS only; platform ${process.platform}; this is not a pass`);
}

function buildBinaries(names: string[]): string {
  const args = ['build', '--locked', ...names.flatMap((n) => ['--bin', n])];
  const run = spawnSync('cargo', args, {
    cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' },
  });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status === 0) return '';
  return `cargo ${args.join(' ')} failed:\n${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download/.test(l)).join('\n').slice(0, 4000)}`;
}

export function useBinaries(...names: string[]): void {
  let error = '';
  beforeAll(() => { error = buildBinaries(names); }, 3_600_000);
  beforeEach(() => { expect(error, `the binaries build: ${names.join(', ')}`).toBe(''); });
}

export function linesOf(bin: string, command: string, inputs: JsonObject[], timeoutMs = 1_800_000): JsonObject[] {
  const run = spawnSync(bin, [command], {
    cwd: REPO, input: `${inputs.map((v) => JSON.stringify(v)).join('\n')}\n`, encoding: 'utf8',
    maxBuffer: 512 * 1024 * 1024, timeout: timeoutMs, killSignal: 'SIGKILL',
  });
  const shown = `${bin.split('/').at(-1)} ${command}`;
  if (run.error) throw Error(`${shown}: ${run.error.message}`);
  expect(run.status, `${shown} exited 0; stderr: ${(run.stderr ?? '').slice(-2000)}`).toBe(0);
  const lines = run.stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${shown}: one answer per line`).toBe(inputs.length);
  return lines.map((l, i) => obj(JSON.parse(l) as JsonValue, `${shown}: answer ${i}`));
}

export type Rgb = [number, number, number];
export const WHITE: Rgb = [255, 255, 255];
export const CARD: Rgb = [24, 24, 24];

export interface Label { text: string; x: number; y: number; size: number; weight: number; font: string; color: Rgb }
export interface Frame { labels: Label[] }
export interface GlyphBox { w: number; h: number }
export interface WindowUpload { upload_bytes: number; upload_whole_pages: number; pages: number[] }
export interface FrameReport { new_glyphs: GlyphBox[]; windows: WindowUpload[] }
export type UploadMode = 'rect' | 'ring32';

export const label = (text: string, size: number, x: number, y: number, weight = 400, font = 'body'): Label => ({ text, x, y, size, weight, font, color: WHITE });

export function renderFrames(frames: Frame[], card: { w: number; h: number }, upload?: UploadMode): FrameReport[] {
  requireMacos();
  const request: JsonObject = { card: { ...card, color: CARD }, windows: 1, frames: frames as unknown as JsonValue };
  if (upload !== undefined) request['upload'] = upload;
  const report = linesOf(TEXT_RENDER, 'render', [request])[0]!;
  if (report['ok'] === false && report['code'] === 'unsupported_platform') expect.fail('INCONCLUSIVE: deep-text-render answers unsupported_platform; this is not a pass');
  expect(report['ok'], `deep-text-render refused the request (an unknown \`upload\` value answers bad_input): ${JSON.stringify(report).slice(0, 300)}`).toBe(true);
  const list = arr(report['frames'], 'report.frames');
  expect(list.length, 'one report per frame').toBe(frames.length);
  return list.map((entry, i) => {
    const f = obj(entry, `frames[${i}]`);
    return {
      new_glyphs: arr(f['new_glyphs'], `frames[${i}].new_glyphs`).map((g) => ({ w: num(obj(g, 'glyph')['w'], 'w'), h: num(obj(g, 'glyph')['h'], 'h') })),
      windows: arr(f['windows'], `frames[${i}].windows`).map((w, k) => {
        const o = obj(w, `frames[${i}].windows[${k}]`);
        return {
          upload_bytes: num(o['upload_bytes'], `frames[${i}].windows[${k}].upload_bytes`),
          upload_whole_pages: num(o['upload_whole_pages'], `frames[${i}].windows[${k}].upload_whole_pages`),
          pages: arr(o['pages'], `frames[${i}].windows[${k}].pages`) as number[],
        };
      }),
    };
  });
}

export interface Image { width: number; height: number; rgba: Uint8Array }

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

export function readPng(path: string): Image {
  expect(existsSync(path), `the PNG ${path.split('/').at(-1)} was written`).toBe(true);
  const file = readFileSync(path);
  let at = 8;
  let width = 0; let height = 0; let depth = 0; let color = 0;
  const data: Buffer[] = [];
  while (at < file.length) {
    const length = file.readUInt32BE(at);
    const type = file.toString('latin1', at + 4, at + 8);
    const body = file.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + length;
  }
  if (depth !== 8 || (color !== 2 && color !== 6)) throw Error(`PNG depth ${depth} color type ${color}`);
  const channels = color === 6 ? 4 : 3;
  const stride = width * channels;
  const raw = inflateSync(Buffer.concat(data));
  const rgba = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels]! : 0;
      const b = previous[i]!;
      const c = i >= channels ? previous[i - channels]! : 0;
      const v = filter === 0 ? line[i]! : filter === 1 ? line[i]! + a : filter === 2 ? line[i]! + b : filter === 3 ? line[i]! + ((a + b) >> 1) : line[i]! + paeth(a, b, c);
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

export function summedCoverage(image: Image): number {
  let sum = 0;
  for (let i = 0; i < image.width * image.height; i++) sum += image.rgba[i * 4]! / 255;
  return sum;
}
