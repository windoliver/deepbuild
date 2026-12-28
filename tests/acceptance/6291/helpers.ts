import { execFileSync, spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type Size = [number, number];

export const AC = { 1: 'AC1 #6291.7a9e32b3', 2: 'AC2 #6291.eb148bf6', 3: 'AC3 #6291.ff951faa', 4: 'AC4 #6291.b758d080' } as const;
const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TARGET = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const BUILD_LIMIT = 7_200_000;

const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');
const said = (r: SpawnSyncReturns<string>): string =>
  tilde(`${r.error?.message ?? ''}\n${r.stdout ?? ''}\n${r.stderr ?? ''}`.split('\n').filter((l) => !/Blocking waiting|Compiling|Downloaded|Downloading/.test(l)).join('\n').trim()).slice(-3000);
export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${tilde(reason)}; this is not a pass`);
}
export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`these frames draw on macOS's Metal device; this is ${process.platform}`);
}
export function none(failures: readonly string[], what: string): void {
  expect(failures.length, `${what}: ${failures.length} failures, the first of them:\n  ${failures.slice(0, 12).join('\n  ')}`).toBe(0);
}
export function namesPixel(failures: readonly string[], what: string): void {
  expect(failures.length, `${what} fails the check, but the check found nothing wrong`).toBeGreaterThan(0);
  expect(failures[0], `${what}: its failure names a pixel`).toMatch(/pixel \(\d+, \d+\)/);
}
export const machine = (): JsonObject => ({
  model: execFileSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8' }).trim(), macosBuild: execFileSync('sw_vers', ['-buildVersion'], { encoding: 'utf8' }).trim(),
});

function cleanEnv(): NodeJS.ProcessEnv {
  const kept = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  return {
    ...kept, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', CARGO_TARGET_DIR: TARGET, DEEP_LEASE_WAIT: process.env['DEEP_LEASE_WAIT'] ?? '60',
    ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
  };
}
export function useGpu(): () => string {
  let dir = ''; let error = 'deep-gpu was not built';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-6291-bin-'));
    const r = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', 'build', '--locked', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu', '--features', 'test-seam'], { cwd: REPO, encoding: 'utf8', maxBuffer: 2 ** 28, env: cleanEnv() });
    error = r.status === 0 ? '' : `${/no grant/i.test(said(r)) ? 'INCONCLUSIVE: no build grant came' : 'the build failed'}: ${said(r)}`;
    if (!error) copyFileSync(join(TARGET, 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  }, BUILD_LIMIT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => { expect(error, 'deep-gpu builds').toBe(''); return join(dir, 'deep-gpu'); };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-6291-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => dir;
}

export interface Shot { light: (at: [number, number]) => [number, number, number]; bytes: (at: [number, number]) => Buffer }
export function pixelsOfPng(png: Buffer): Buffer {
  const width = png.readUInt32BE(16); const height = png.readUInt32BE(20); const channels = png[25] === 6 ? 4 : 3; const parts: Buffer[] = [];
  for (let at = 8; at < png.length; at += 12 + png.readUInt32BE(at)) if (png.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
  const raw = inflateSync(Buffer.concat(parts)); const stride = width * channels; const rows = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    for (let i = 0; i < stride; i++) {
      const left = i >= channels ? rows[y * stride + i - channels]! : 0; const up = y > 0 ? rows[(y - 1) * stride + i]! : 0; const corner = i >= channels && y > 0 ? rows[(y - 1) * stride + i - channels]! : 0;
      const [dl, du, dc] = [Math.abs(up - corner), Math.abs(left - corner), Math.abs(left + up - 2 * corner)];
      const guess = [0, left, up, (left + up) >> 1, dl <= du && dl <= dc ? left : du <= dc ? up : corner][filter]!;
      rows[y * stride + i] = (raw[y * (stride + 1) + 1 + i]! + guess) & 255;
    }
  }
  const rgb = Buffer.alloc(width * height * 3);
  for (let p = 0; p < width * height; p++) rows.copy(rgb, p * 3, p * channels, p * channels + 3);
  return rgb;
}
export function shotOf(final: Buffer, linear: Buffer, [w]: Size): Shot {
  const rgb = pixelsOfPng(final);
  return {
    light: ([x, y]) => { const o = (y * w + x) * 16; return [linear.readFloatLE(o), linear.readFloatLE(o + 4), linear.readFloatLE(o + 8)]; },
    bytes: ([x, y]) => { const p = y * w + x; return Buffer.concat([rgb.subarray(p * 3, p * 3 + 3), linear.subarray(p * 16, p * 16 + 16)]); },
  };
}
export type Draw = [document: JsonObject, call: (doc: string) => JsonObject];
export function draw(bin: string, out: string, size: Size, draws: readonly Draw[], planted?: 'water_reads_resolved_bed'): Shot[] {
  const calls = draws.map(([document, call], i) => { const doc = join(out, `document-${i}.json`); writeFileSync(doc, JSON.stringify(document)); return call(doc); });
  const args = ['run', ...(planted ? ['--planted', planted] : [])]; const what = `deep-gpu ${args.join(' ')}`;
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 2 ** 30, env: cleanEnv() });
  expect(r.status, `${what} exits 0: ${said(r)}`).toBe(0);
  const answer = JSON.parse(r.stdout) as { ok?: boolean; replies?: { code?: string; frames?: { final: string; linear: string }[] }[] };
  expect(answer.ok, `${what} answers the run: ${r.stdout.slice(0, 1500)}`).toBe(true);
  expect(answer.replies?.length, `${what} answers every call`).toBe(calls.length);
  return answer.replies!.map((reply, i) => {
    if (reply.code === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
    const frame = reply.frames?.at(-1);
    expect(frame, `${what} draws document ${i}: ${JSON.stringify(reply).slice(0, 1500)}`).toBeDefined();
    const linear = readFileSync(join(out, `${frame!.linear}.f32`));
    expect(linear.length, `the linear target of document ${i} holds ${size.join(' × ')} pixels`).toBe(size[0] * size[1] * 16);
    return shotOf(readFileSync(join(out, `${frame!.final}.png`)), linear, size);
  });
}
