import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const CARGO_ENV: NodeJS.ProcessEnv = {
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
};
const MIB = 1024 * 1024;

export const TIMEOUT = 5_400_000;

export const AC = {
  1: 'AC1 #928.a4a894ab',
  2: 'AC2 #928.95f1aa28',
  3: 'AC3 #928.8dc440c5',
  4: 'AC4 #928.c528987c',
  5: 'AC5 #928.a07af53a',
  6: 'AC6 #928.d96feebb',
} as const;

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}; this is not a pass`); };
export const inconclusive = (why: string): never => { throw Error(`INCONCLUSIVE: ${why}; this is not a pass`); };

export const FLICKS = 705_600_000;
export const RATE = 48_000;
export const SAMPLE = FLICKS / RATE;
export const BLOCK = 128;
export const BLOCK_FLICKS = BLOCK * SAMPLE;
export function secs(s: number): number {
  const f = Math.round(s * FLICKS);
  if (Math.abs(f - s * FLICKS) > 1e-3) throw Error(`${s} s is not a whole number of flicks`);
  return f;
}
export const sampleAt = (t: number): number => Math.ceil(t / SAMPLE);
export const flicks = (t: number): string => t.toLocaleString('en-US');
export const sOf = (t: number): string => `${(t / FLICKS).toFixed(3)} s`;
export const fmt = (x: number, digits = 4): string => (Number.isFinite(x) ? x.toFixed(digits) : String(x));

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const show = (v: JsonValue | undefined, n = 1500): string => JSON.stringify(v)?.slice(0, n) ?? 'undefined';
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${show(v, 600)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${show(v, 600)}`).toBe(true);
  return v as JsonValue[];
}
export function int(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isSafeInteger(v), `${what} is a whole number, got ${show(v)}`).toBe(true);
  return v as number;
}
export function num(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a finite number, got ${show(v)}`).toBe(true);
  return v as number;
}
export function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string, got ${show(v, 600)}`).toBe('string');
  return v as string;
}
export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 30).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], named: RegExp, what: string): void {
  expect(failures.length, `${what}: the check fails the planted program`).toBeGreaterThan(0);
  expect(failures.some((f) => named.test(f)), `${what}: a failure names ${named}; the failures:\n  ${failures.slice(0, 12).join('\n  ')}`).toBe(true);
}
export function once<T>(run: () => T): () => T {
  let made: { value: T } | undefined;
  return () => (made ??= { value: run() }).value;
}

function cargo(args: string[], cwd: string): string {
  const run = spawnSync('cargo', args, { cwd, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...CARGO_ENV } });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${args.join(' ')} failed:\n${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Updating|Locking|was not used|^help:|^\s{6}/.test(l)).join('\n').slice(-4000)}`;
  return '';
}

const SHOW = 'deep-show';
let binsDir = '';
let built: { bin: string; error: string } | null = null;
function build(): { bin: string; error: string } {
  if (built) return built;
  const lent = process.env['DEEP_BIN_DIR'];
  if (lent && existsSync(join(lent, exe(SHOW)))) return (built = { bin: join(lent, exe(SHOW)), error: '' });
  if (!binsDir) binsDir = mkdtempSync(join(tmpdir(), 'deep-928-bins-'));
  const bin = join(binsDir, exe(SHOW));
  const error = cargo(['build', '--locked', '--bin', SHOW], REPO);
  if (error === '') copyFileSync(join(TARGET, 'debug', exe(SHOW)), bin, constants.COPYFILE_FICLONE);
  return (built = { bin, error });
}
function showBin(): string {
  const b = build();
  expect(b.error, `${SHOW} builds on this host (cargo build --locked --bin ${SHOW})`).toBe('');
  return b.bin;
}
export function prebuildShow(): void {
  beforeAll(() => { build(); }, TIMEOUT);
}
afterAll(() => { if (binsDir) rmSync(binsDir, { recursive: true, force: true }); binsDir = ''; built = null; });

export type ShowPlanted =
  | 'doppler_from_frame_delta' | 'doppler_read_restarts_at_seek' | 'listener_stays_camera'
  | 'zone_tests_listener_position' | 'doppler_and_zones_each_sample';

export interface Shown { replies: JsonObject[]; ms: number }
export function runShowTimed(evidence: string, calls: JsonObject[], what: string, planted?: ShowPlanted): Shown {
  const tag = planted ? `${what} (planted ${planted})` : what;
  const bin = showBin();
  const scenario: JsonObject = { evidence, ...(planted ? { planted } : {}), calls };
  const started = performance.now();
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 2048 * MIB, timeout: 3_600_000, killSignal: 'SIGKILL' });
  const ms = performance.now() - started;
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${tag}: deep-show run did not finish within its timeout`);
  const stdout = r.stdout ?? '';
  expect(r.status, `${tag}: deep-show run exits 0 (${r.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 800)}; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${tag}: one answer line`).toBe(1);
  let parsed: JsonValue;
  try { parsed = JSON.parse(lines[0]!) as JsonValue; } catch { parsed = lines[0]!; }
  const out = obj(parsed, `${tag}: the answer`);
  expect(out['ok'], `${tag}: deep-show run answers the scenario ok; got ${show(out)}`).toBe(true);
  const replies = arr(out['replies'], `${tag}: replies`).map((x, i) => obj(x, `${tag}: replies[${i}]`));
  expect(replies.length, `${tag}: one reply per call`).toBe(calls.length);
  return { replies, ms };
}
export const runShow = (evidence: string, calls: JsonObject[], what: string, planted?: ShowPlanted): JsonObject[] => runShowTimed(evidence, calls, what, planted).replies;

export interface Segment { from: number; to: number; write?: boolean }
export const mediaMixCall = (doc: JsonObject, segments: Segment[]): JsonObject =>
  ({ call: 'media_mix', doc, segments: segments.map((s) => ({ from: s.from, to: s.to, ...(s.write ? { write: true } : {}) })) });
export interface SegmentReply { from: number; to: number; first: number; frames: number; channels: number; sha256: string; wav: string | null }
export interface Mix { segments: SegmentReply[]; raw: JsonObject }
export function mixOf(reply: JsonObject, segments: Segment[], what: string): Mix {
  const m = obj(reply['mix'], `${what}: mix (the reply was ${show(reply, 900)})`);
  expect(int(m['sample_rate'], `${what}: mix.sample_rate`), `${what}: mix.sample_rate is 48,000 Hz`).toBe(RATE);
  const segs = arr(m['segments'], `${what}: mix.segments`);
  expect(segs.length, `${what}: one segment reply per segment asked`).toBe(segments.length);
  return {
    segments: segs.map((v, i) => {
      const w = `${what}: mix.segments[${i}]`;
      const g = obj(v, w);
      const first = int(g['first'], `${w}.first`);
      expect(first, `${w}.first is the first sample at or after its from`).toBe(sampleAt(segments[i]!.from));
      return { from: segments[i]!.from, to: segments[i]!.to, first, frames: int(g['frames'], `${w}.frames`), channels: int(g['channels'], `${w}.channels`), sha256: str(g['sha256'], `${w}.sha256`), wav: segments[i]!.write ? str(g['wav'], `${w}.wav (asked with write: true)`) : null };
    }),
    raw: m,
  };
}

export interface BlockRow { t: number; pitch: number; gain: number; pan: number; sends: Record<string, number> }
function blockRowsOf(v: JsonValue | undefined, what: string): BlockRow[] {
  const rows = arr(v, `${what}.blocks (one row per audio block of 128 samples)`).map((x, i) => {
    const w = `${what}.blocks[${i}]`;
    const o = obj(x, w);
    const sends = obj(o['sends'], `${w}.sends`);
    return {
      t: int(o['t'], `${w}.t`), pitch: num(o['pitch'], `${w}.pitch`), gain: num(o['gain'], `${w}.gain`), pan: num(o['pan'], `${w}.pan`),
      sends: Object.fromEntries(Object.entries(sends).map(([bus, db]) => [bus, num(db, `${w}.sends.${bus}`)])),
    };
  });
  expect(rows.length, `${what}.blocks holds rows`).toBeGreaterThan(0);
  for (const r of rows) expect(r.t % BLOCK_FLICKS, `${what}: a block row's t (${flicks(r.t)}) is a block's first sample in flicks, a multiple of ${flicks(BLOCK_FLICKS)}`).toBe(0);
  return rows;
}
export function emitterBlocks(mix: Mix, id: string, what: string): BlockRow[] {
  const emitters = obj(mix.raw['emitters'], `${what}: mix.emitters (each Emitter's analysis bake readings)`);
  return blockRowsOf(obj(emitters[id], `${what}: mix.emitters.${id}`)['blocks'], `${what}: mix.emitters.${id}`);
}
export interface VoiceBlocks { spawn: string; occurrence: number; blocks: BlockRow[] }
export function voiceBlocks(mix: Mix, what: string): VoiceBlocks[] {
  return arr(mix.raw['voices'], `${what}: mix.voices`).map((v, i) => {
    const w = `${what}: mix.voices[${i}]`;
    const o = obj(v, w);
    return { spawn: str(o['spawn'], `${w}.spawn`), occurrence: int(o['occurrence'], `${w}.occurrence`), blocks: blockRowsOf(o['blocks'], w) };
  });
}
export const blockIndexOf = (t: number): number => Math.floor(t / BLOCK_FLICKS);
export function blockHolding(rows: BlockRow[], t: number, what: string): BlockRow {
  const start = blockIndexOf(t) * BLOCK_FLICKS;
  const row = rows.find((r) => r.t === start);
  expect(row, `${what}: a block row has t ${flicks(start)}, the block holding ${sOf(t)}`).toBeDefined();
  return row!;
}
export const blockName = (r: BlockRow): string => `block ${blockIndexOf(r.t)} (t ${flicks(r.t)} flicks, ${sOf(r.t)})`;

export function putEvidence(evidence: string, bytes: Uint8Array): string {
  const h = sha256(bytes);
  mkdirSync(join(evidence, h.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, h.slice(0, 2), h.slice(2)), bytes);
  return h;
}
function getEvidence(evidence: string, h: string, what: string): Buffer {
  const path = join(evidence, h.slice(0, 2), h.slice(2));
  expect(existsSync(path), `${what}: the evidence store holds ${h}`).toBe(true);
  const bytes = readFileSync(path);
  expect(sha256(bytes), `${what}: the stored file hashes to its name`).toBe(h);
  return bytes;
}
export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-928-')); made.push(d); return d; };
}

export function tone(hz: number, frames: number, amp: number): Float32Array {
  const x = new Float32Array(frames);
  for (let i = 0; i < frames; i++) x[i] = amp * Math.cos((2 * Math.PI * hz * i) / RATE);
  return x;
}
function encodeWav16(samples: Float32Array): Buffer {
  const data = samples.length * 2;
  const b = Buffer.alloc(44 + data);
  b.write('RIFF', 0, 'ascii'); b.writeUInt32LE(36 + data, 4); b.write('WAVE', 8, 'ascii');
  b.write('fmt ', 12, 'ascii'); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36, 'ascii'); b.writeUInt32LE(data, 40);
  for (let i = 0; i < samples.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i]!)) * 32767), 44 + 2 * i);
  return b;
}
interface Wav { rate: number; channels: Float32Array[]; float: boolean }
function decodeWav(bytes: Buffer, what: string): Wav {
  expect(bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WAVE', `${what} is a RIFF WAVE file`).toBe(true);
  let fmtChunk: { tag: number; nch: number; rate: number; bits: number } | null = null; let data: Buffer | null = null;
  for (let o = 12; o + 8 <= bytes.length;) {
    const id = bytes.toString('ascii', o, o + 4); const size = bytes.readUInt32LE(o + 4); const body = bytes.subarray(o + 8, Math.min(bytes.length, o + 8 + size));
    if (id === 'fmt ') { let tag = body.readUInt16LE(0); if (tag === 0xfffe && body.length >= 26) tag = body.readUInt16LE(24); fmtChunk = { tag, nch: body.readUInt16LE(2), rate: body.readUInt32LE(4), bits: body.readUInt16LE(14) }; } else if (id === 'data') data = body;
    o += 8 + size + (size % 2);
  }
  expect(fmtChunk !== null && data !== null, `${what} has fmt and data chunks`).toBe(true);
  const { tag, nch, rate, bits } = fmtChunk!;
  expect((tag === 3 && bits === 32) || (tag === 1 && bits === 16), `${what} is float 32-bit or PCM 16-bit, got format ${tag} at ${bits} bits`).toBe(true);
  const width = bits / 8; const frames = Math.floor(data!.length / (width * nch));
  const channels = Array.from({ length: nch }, () => new Float32Array(frames));
  for (let i = 0; i < frames; i++) for (let c = 0; c < nch; c++) { const o = (i * nch + c) * width; channels[c]![i] = tag === 3 ? data!.readFloatLE(o) : data!.readInt16LE(o) / 32768; }
  return { rate, channels, float: tag === 3 };
}
export function asset(evidence: string, samples: Float32Array): string {
  return putEvidence(evidence, encodeWav16(samples));
}

export interface Pcm { first: number; frames: number; channels: Float32Array[] }
export function f32le(p: Pcm, from: number, to: number): Buffer {
  const b = Buffer.alloc((to - from) * p.channels.length * 4);
  let o = 0;
  for (let n = from; n < to; n++) for (const c of p.channels) { b.writeFloatLE(c[n - p.first]!, o); o += 4; }
  return b;
}
export function pcmOf(evidence: string, g: SegmentReply, what: string): Pcm {
  expect(g.wav, `${what}: a WAV was written (write: true)`).not.toBeNull();
  const wav = decodeWav(getEvidence(evidence, g.wav!, `${what}: the WAV`), `${what}: the WAV ${g.wav}`);
  expect(wav.float, `${what}: the WAV is IEEE float 32-bit, the mix's own samples`).toBe(true);
  expect(wav.channels.length, `${what}: the WAV's channel count is the reply's`).toBe(g.channels);
  expect(wav.channels[0]!.length, `${what}: the WAV holds the reply's frames`).toBe(g.frames);
  const p = { first: g.first, frames: g.frames, channels: wav.channels };
  expect(sha256(f32le(p, g.first, g.first + g.frames)), `${what}: the WAV's samples, interleaved f32le, hash to the reply's sha256`).toBe(g.sha256);
  return p;
}
export const SILENCE = 2 ** -20;
export function peak(p: Pcm, ch: number, from: number, to: number): number {
  let m = 0;
  for (let n = from; n < to; n++) m = Math.max(m, Math.abs(p.channels[ch]![n - p.first]!));
  return m;
}

export interface Load { start: number; end: number }
export interface Judged { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason?: string }
interface Benchmark {
  validateBudgets(current: unknown, base: unknown): void;
  fingerprint(): Record<string, unknown>;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[]; idle: (number | null)[] }): Judged;
}
export const benchmark = (): Promise<Benchmark> => import(join(REPO, 'scripts', 'benchmark.mjs')) as Promise<Benchmark>;
export interface Readings { runs: number[]; loads: Load[]; idle: (number | null)[] }
export async function fiveAfterWarmUp(one: () => number): Promise<Readings> {
  const { idleMark, idleSince } = await benchmark();
  const out: Readings = { runs: [], loads: [], idle: [] };
  for (let r = 0; r < 6; r++) {
    const start = loadavg()[0]!;
    const mark = idleMark();
    const value = one();
    const idle = idleSince(mark);
    if (r > 0) { out.runs.push(value); out.loads.push({ start, end: loadavg()[0]! }); out.idle.push(idle); }
  }
  return out;
}
export async function judgeReadings(limit: number, readings: Readings): Promise<{ judged: Judged; machine: Record<string, unknown> }> {
  const { fingerprint, judgeLimit } = await benchmark();
  const machine = fingerprint();
  return { judged: judgeLimit({ limit, runs: readings.runs, fingerprint: machine, loads: readings.loads, idle: readings.idle }), machine };
}
