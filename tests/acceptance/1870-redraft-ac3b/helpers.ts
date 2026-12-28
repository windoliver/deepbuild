import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

export const shown = (value: JsonValue | undefined, at = 1500): string => JSON.stringify(value)?.slice(0, at) ?? 'undefined';

export function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function inconclusive(reason: string): never {
  return expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}

const BUILD = ['build', '--locked', '--bin', 'deep-show'];

export function buildDeepShow(): string {
  const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
  const run = spawnSync('cargo', BUILD, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  if (run.error) throw new Error(`BLOCKED: cargo could not run: ${run.error.message}`);
  if (run.status !== 0) throw new Error(`BLOCKED: cargo ${BUILD.join(' ')} failed:\n${(run.stderr ?? '').slice(-4000)}`);
  return join(process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target'), 'debug', 'deep-show');
}

export function deepShowScreen(bin: string, scenario: JsonObject): JsonObject {
  const run = spawnSync(bin, ['screen'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 600_000, killSignal: 'SIGKILL' });
  if (run.error) return expect.fail(`deep-show screen did not finish: ${run.error.message}`);
  expect(run.status, `deep-show screen exits 0 (${run.signal ?? 'no signal'}); stderr: ${(run.stderr ?? '').slice(-2000)}`).toBe(0);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `deep-show screen answers one line: ${(run.stdout ?? '').slice(0, 1500)}`).toBe(1);
  const answer = JSON.parse(lines[0]!) as JsonValue;
  expect(isObject(answer), `deep-show screen answers an object: ${lines[0]!.slice(0, 1500)}`).toBe(true);
  return answer as JsonObject;
}

function holdsString(value: JsonValue | undefined, text: string): boolean {
  if (value === text) return true;
  if (Array.isArray(value)) return value.some((v) => holdsString(v, text));
  return isObject(value) && Object.values(value).some((v) => holdsString(v, text));
}

function partsForLayer(value: JsonValue | undefined, layer: string): JsonValue[] {
  if (Array.isArray(value)) return value.flatMap((v) => partsForLayer(v, layer));
  if (!isObject(value)) return [];
  const own = value['layer'] === layer ? [value] : [];
  const keyed = layer in value ? [value[layer]!] : [];
  return [...own, ...keyed, ...Object.values(value).flatMap((v) => partsForLayer(v, layer))];
}

export function namesCodeForLayer(reply: JsonObject, layer: string, code: string): boolean {
  return partsForLayer(reply, layer).some((part) => holdsString(part, code));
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
    const length = file.readUInt32BE(at); const type = file.toString('latin1', at + 4, at + 8); const body = file.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; interlace = body[12]!; }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + length;
  }
  expect(depth === 8 && (color === 2 || color === 6) && interlace === 0, `${path} is an 8-bit RGB or RGBA PNG with no interlace (depth ${depth}, color ${color}, interlace ${interlace})`).toBe(true);
  const channels = color === 6 ? 4 : 3; const stride = width * channels;
  const raw = inflateSync(Buffer.concat(data));
  const rgba = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels]! : 0; const b = previous[i]!; const c = i >= channels ? previous[i - channels]! : 0; const x = line[i]!;
      const v = filter === 0 ? x : filter === 1 ? x + a : filter === 2 ? x + b : filter === 3 ? x + ((a + b) >> 1) : x + paeth(a, b, c);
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

export function colorAt(image: Image, x: number, y: number): string {
  const o = (Math.round(y) * image.width + Math.round(x)) * 4;
  return [image.rgba[o]!, image.rgba[o + 1]!, image.rgba[o + 2]!].map((c) => c.toString(16).padStart(2, '0')).join('');
}

export function shareOfColor(image: Image, rect: readonly [number, number, number, number], color: string): number {
  const [x0, y0, x1, y1] = rect.map(Math.round) as [number, number, number, number];
  let same = 0; let all = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { all++; if (colorAt(image, x, y) === color) same++; }
  expect(all, `the rectangle ${rect.join(', ')} holds pixels`).toBeGreaterThan(0);
  return same / all;
}
