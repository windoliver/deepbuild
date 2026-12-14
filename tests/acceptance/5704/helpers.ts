import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const CARGO_ENV: NodeJS.ProcessEnv = {
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
};
const MIB = 1024 * 1024;
const BUILD_TIMEOUT = 3_600_000;
const RUN_TIMEOUT = 900_000;
export const TIMEOUT = 1_800_000;

export const CLIPS = {
  h264: join(HERE, 'fixtures', 'h264-320x240-then-160x120.mp4'),
  av1Shrinks: join(HERE, 'fixtures', 'av1-320x240-then-160x90.mp4'),
  av1Grows: join(HERE, 'fixtures', 'av1-160x90-then-320x240.mp4'),
} as const;
export const PROXY_JOB = { gop: 10, scale: 0.5 } as const;
const CODECS_SRC = join(REPO, 'crates', 'deep-codecs', 'src');
const BASE_READINGS = join(HERE, 'base-proxies.json');
const CLIP_FILE = /\.(?:mp4|m4v|mov|mkv|webm)$/i;

export const shown = (v: unknown, n = 1500): string => JSON.stringify(v)?.slice(0, n) ?? 'undefined';
export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${shown(v, 600)}`).toBe(true);
  return v as JsonObject;
}
function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${shown(v, 600)}`).toBe(true);
  return v as JsonValue[];
}
function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string, got ${shown(v, 600)}`).toBe('string');
  return v as string;
}
function int(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isSafeInteger(v), `${what} is a whole number, got ${shown(v, 200)}`).toBe(true);
  return v as number;
}
const blocked = (why: string): never => expect.fail(`BLOCKED: ${why}; this is not a pass`);
export const sha256 = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');
export const platformName = (): string => `${process.platform === 'darwin' ? 'macOS' : process.platform === 'linux' ? 'Linux' : process.platform} (${process.arch})`;

const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);
function cargo(args: string[]): string {
  const run = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', ...args], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...CARGO_ENV } });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `scripts/lease cargo ${args.join(' ')} failed:\n${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Updating|Locking|^warning|^\s*(\||=|-->)|^\s*\d+ \|/.test(l)).join('\n').slice(-4000)}`;
  return '';
}
export function useDeepShow(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-5704-bin-'));
    error = cargo(['build', '--locked', '--bin', 'deep-show']);
    if (error === '') copyFileSync(join(TARGET, 'debug', exe('deep-show')), join(dir, exe('deep-show')));
  }, BUILD_TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    if (/cargo could not run/.test(error)) blocked(`${error}: this machine lacks the Rust toolchain`);
    expect(error, 'deep-show builds: scripts/lease cargo build --locked --bin deep-show').toBe('');
    return join(dir, exe('deep-show'));
  };
}
export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-5704-')); made.push(d); return d; };
}

export function runShow(bin: string, evidence: string, calls: JsonObject[], what: string): JsonObject[] {
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify({ evidence, calls })}\n`, encoding: 'utf8', maxBuffer: 256 * MIB, timeout: RUN_TIMEOUT, killSignal: 'SIGKILL' });
  expect(run.error?.message ?? '', `${what}: deep-show run finishes`).toBe('');
  expect(run.status, `${what}: deep-show run exits 0 (${run.signal ?? 'no signal'}); stdout: ${(run.stdout ?? '').slice(0, 800)}; stderr: ${(run.stderr ?? '').slice(-2000)}`).toBe(0);
  const lines = run.stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one answer line for the one scenario line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${what}: the answer`);
  expect(answer['ok'], `${what}: deep-show run answers the scenario ok, got ${shown(answer, 800)}`).toBe(true);
  const replies = arr(answer['replies'], `${what}: replies`).map((r, i) => obj(r, `${what}: replies[${i}]`));
  expect(replies.length, `${what}: one reply a call`).toBe(calls.length);
  return replies;
}
export const decodeCall = (path: string, out: string): JsonObject => ({ call: 'media_decode', path, out, format: 'yuv' });
export const proxyCall = (path: string): JsonObject => ({ call: 'media_proxy', path, gop: PROXY_JOB.gop, scale: PROXY_JOB.scale });
export const refusalOf = (reply: JsonObject, what: string): JsonObject | null => ('refused' in reply ? obj(reply['refused'], `${what}: refused`) : null);

export interface Decoded { refused: JsonObject | null; bytes: number[] }
export function decodedOf(reply: JsonObject, out: string, what: string): Decoded {
  const refused = refusalOf(reply, what);
  if (refused) return { refused, bytes: [] };
  const d = obj(reply['decoded'], `${what}: decoded (no refusal)`);
  const video = arr(d['streams'], `${what}: decoded.streams`).map((s, i) => obj(s, `${what}: decoded.streams[${i}]`)).filter((s) => s['type'] === 'video');
  expect(video.length, `${what}: one decoded video stream`).toBe(1);
  const frames = arr(video[0]!['frames'], `${what}: decoded video frames`);
  return { refused: null, bytes: frames.map((f, k) => statSync(join(out, str(obj(f, `${what}: frames[${k}]`)['file'], `${what}: frames[${k}].file`))).size) };
}
export const i420Bytes = (w: number, h: number): number => w * h + 2 * Math.ceil(w / 2) * Math.ceil(h / 2);

export function keptProxies(evidence: string): string[] {
  const kept: string[] = [];
  const walk = (dir: string): void => {
    if (!existsSync(dir)) return;
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) { walk(p); continue; }
      const b = readFileSync(p);
      if (b.subarray(4, 8).toString('latin1') === 'ftyp' || b.subarray(0, 9).toString('latin1') === '{"proxy":') kept.push(relative(evidence, p));
    }
  };
  walk(evidence);
  return kept;
}
export const keptFile = (evidence: string, sha: string): string => join(evidence, sha.slice(0, 2), sha.slice(2));

interface Tools { ffmpeg: string; ffprobe: string }
let tools: Tools | null | undefined;
function findTool(name: 'ffmpeg' | 'ffprobe'): string | null {
  const env = process.env[name === 'ffmpeg' ? 'DEEP_FFMPEG' : 'DEEP_FFPROBE'];
  for (const c of [env, name, `/opt/homebrew/bin/${name}`, `/usr/local/bin/${name}`].filter((c): c is string => !!c)) {
    const r = spawnSync(c, ['-hide_banner', '-version'], { encoding: 'utf8' });
    if (!r.error && r.status === 0) return c;
  }
  return null;
}
function ffTools(): Tools {
  if (tools === undefined) {
    const ffmpeg = findTool('ffmpeg');
    const ffprobe = findTool('ffprobe');
    tools = ffmpeg && ffprobe ? { ffmpeg, ffprobe } : null;
  }
  return tools ?? blocked('ffmpeg and ffprobe read the clips and the proxies; none was found on PATH, /opt/homebrew/bin, /usr/local/bin or DEEP_FFMPEG/DEEP_FFPROBE. Unblock: brew install ffmpeg');
}

export interface Frame { at: number; width: number; height: number }
export function framesOf(path: string, what: string): Frame[] {
  const run = spawnSync(ffTools().ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=time_base:frame=pts,width,height', '-of', 'json', path], { encoding: 'utf8', maxBuffer: 64 * MIB });
  expect(run.status, `${what}: ffprobe reads ${path}: ${run.stderr ?? ''}`).toBe(0);
  const j = obj(JSON.parse(run.stdout) as JsonValue, `${what}: ffprobe's answer`);
  const tb = str(obj(arr(j['streams'], `${what}: ffprobe streams`)[0], `${what}: ffprobe stream`)['time_base'], `${what}: time_base`).split('/').map(Number);
  expect(tb.length === 2 && tb.every((n) => Number.isSafeInteger(n) && n > 0), `${what}: time_base is n/d`).toBe(true);
  return arr(j['frames'], `${what}: ffprobe frames`).map((f, k) => {
    const o = obj(f, `${what}: frame ${k}`);
    return { at: (int(o['pts'], `${what}: frame ${k} pts`) * tb[0]!) / tb[1]!, width: int(o['width'], `${what}: frame ${k} width`), height: int(o['height'], `${what}: frame ${k} height`) };
  }).sort((a, b) => a.at - b.at);
}
export function lumaOf(path: string, what: string): number[] {
  const run = spawnSync(ffTools().ffmpeg, ['-hide_banner', '-v', 'error', '-nostdin', '-i', path, '-map', '0:v:0', '-vf', 'extractplanes=y,scale=8:8:flags=area', '-fps_mode', 'passthrough', '-pix_fmt', 'gray', '-f', 'rawvideo', '-'], { maxBuffer: 64 * MIB });
  expect(run.status, `${what}: ffmpeg decodes ${path}: ${run.stderr?.toString() ?? ''}`).toBe(0);
  const b = run.stdout;
  const means: number[] = [];
  for (let at = 0; at + 64 <= b.length; at += 64) means.push(b.subarray(at, at + 64).reduce((s, v) => s + v, 0) / 64);
  return means;
}
export const sizeOf = (f: Frame): string => `${f.width}×${f.height}`;

export interface Raw { reply: JsonObject; bytes: Buffer | null }
export function rawProxy(bin: string, clip: string, out: string, what: string): Raw {
  const job = { op: 'proxy', path: clip, out, gop: PROXY_JOB.gop, scale: PROXY_JOB.scale };
  const run = spawnSync(bin, ['decode-worker'], { cwd: REPO, input: `${JSON.stringify(job)}\n`, encoding: 'utf8', maxBuffer: 64 * MIB, timeout: RUN_TIMEOUT, killSignal: 'SIGKILL' });
  expect(run.error?.message ?? '', `${what}: the decode worker finishes`).toBe('');
  expect(run.status, `${what}: the decode worker exits 0 at its input's end (${run.signal ?? 'no signal'}): ${(run.stderr ?? '').slice(-2000)}`).toBe(0);
  const line = run.stdout.split('\n').find((l) => l !== '');
  expect(line, `${what}: the decode worker answers the proxy job`).toBeDefined();
  const reply = obj(obj(JSON.parse(line!) as JsonValue, `${what}: the decode worker's answer`)['reply'], `${what}: reply`);
  return { reply, bytes: isObject(reply['proxy']) && existsSync(out) ? readFileSync(out) : null };
}
export function codecClips(): string[] {
  const found: string[] = [];
  const walk = (dir: string): void => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (CLIP_FILE.test(e.name)) found.push(relative(REPO, p).split('\\').join('/'));
    }
  };
  walk(CODECS_SRC);
  return found.sort();
}
export function baseReadings(): Record<string, string | null> | null {
  const record = obj(JSON.parse(readFileSync(BASE_READINGS, 'utf8')) as JsonValue, 'base-proxies.json');
  const mine = record[process.platform];
  if (!isObject(mine)) return null;
  return Object.fromEntries(Object.entries(mine).map(([clip, sha]) => [clip, sha === null ? null : str(sha, `base-proxies.json: ${process.platform}: ${clip}`)]));
}
