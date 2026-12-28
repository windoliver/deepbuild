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
  1: 'AC1 #293.3db8fc48',
  2: 'AC2 #293.c3cc1835',
  3: 'AC3 #293.964b035c',
  4: 'AC4 #293.cf41e198',
  5: 'AC5 #293.f220fe81',
  6: 'AC6 #293.2352ec03',
  7: 'AC7 #293.ed1cc52b',
  8: 'AC8 #293.bf4f3590',
  9: 'AC9 #293.4a293bee',
  10: 'AC10 #293.86d52532',
  11: 'AC11 #293.b2999da4',
  12: 'AC12 #293.4d752e8b',
} as const;

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}; this is not a pass`); };
export const inconclusive = (why: string): never => { throw Error(`INCONCLUSIVE: ${why}; this is not a pass`); };

export const FLICKS = 705_600_000;
export const STEP_60 = FLICKS / 60;
export const RATE = 48_000;
export const SAMPLE = FLICKS / RATE;
export const BLOCK = 128;
export function secs(s: number): number {
  const f = Math.round(s * FLICKS);
  if (Math.abs(f - s * FLICKS) > 1e-3) throw Error(`${s} s is not a whole number of flicks`);
  return f;
}
export const sampleAt = (t: number): number => Math.ceil(t / SAMPLE);
export const sOf = (t: number): string => `${(t / FLICKS).toFixed(3)} s`;
export const atSample = (n: number): string => `sample ${n} (${(n / RATE).toFixed(4)} s)`;
export const flicks = (t: number): string => t.toLocaleString('en-US');
export const dB = (ratio: number): number => 20 * Math.log10(ratio);
export const fmt = (x: number): string => (Number.isFinite(x) ? x.toFixed(3) : String(x));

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
export function firstFailureNames(failures: readonly string[], named: RegExp, what: string): void {
  expect(failures.length, `${what}: the check fails the planted program`).toBeGreaterThan(0);
  expect(named.test(failures[0]!), `${what}: the first failure names ${named}; the failures:\n  ${failures.slice(0, 12).join('\n  ')}`).toBe(true);
}

function cargo(args: string[], cwd: string, env: NodeJS.ProcessEnv): string {
  const run = spawnSync('cargo', args, { cwd, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...CARGO_ENV, ...env } });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${args.join(' ')} failed:\n${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Updating|Locking|was not used|^help:|^\s{6}/.test(l)).join('\n').slice(-4000)}`;
  return '';
}

export type Bin = 'deep-logic' | 'deep-show';
let binsDir = '';
const built = new Map<Bin, { bin: string; error: string }>();
function build(name: Bin): { bin: string; error: string } {
  const known = built.get(name);
  if (known) return known;
  const lent = process.env['DEEP_BIN_DIR'];
  if (lent && existsSync(join(lent, exe(name)))) {
    const b = { bin: join(lent, exe(name)), error: '' };
    built.set(name, b);
    return b;
  }
  if (!binsDir) binsDir = mkdtempSync(join(tmpdir(), 'deep-293-bins-'));
  const bin = join(binsDir, exe(name));
  const error = cargo(['build', '--locked', '--bin', name], REPO, {});
  if (error === '') copyFileSync(join(TARGET, 'debug', exe(name)), bin, constants.COPYFILE_FICLONE);
  const b = { bin, error };
  built.set(name, b);
  return b;
}
function binOf(name: Bin): string {
  const b = build(name);
  expect(b.error, `${name} builds on this host (cargo build --locked --bin ${name})`).toBe('');
  return b.bin;
}
export function prebuild(names: Bin[]): void {
  beforeAll(() => { for (const n of names) build(n); }, TIMEOUT);
}
afterAll(() => { if (binsDir) rmSync(binsDir, { recursive: true, force: true }); binsDir = ''; built.clear(); });

export interface Program { name: string; bytes: Buffer; b64: string; sha: string }
const WAT_DIR = join(HERE, 'wat');
const WAT_TARGET = join(TARGET, 'acceptance-293-wat');
let watBin = '';
function assembler(): string {
  if (watBin) return watBin;
  const error = cargo(['build', '--locked', '--manifest-path', join(WAT_DIR, 'Cargo.toml')], WAT_DIR, { CARGO_TARGET_DIR: WAT_TARGET });
  if (error) blocked(`this suite's assembler (tests/acceptance/293/wat) didn't build: ${error}`);
  watBin = join(WAT_TARGET, 'debug', exe('acceptance-293-wat'));
  return watBin;
}
const assembled = new Map<string, Program>();
export function assemble(name: string, text: string): Program {
  const known = assembled.get(`${name}\n${text}`);
  if (known) return known;
  const dir = mkdtempSync(join(tmpdir(), 'deep-293-wat-'));
  try {
    const file = join(dir, `${name}.wat`);
    writeFileSync(file, text);
    const run = spawnSync(assembler(), [dir, file], { encoding: 'utf8', maxBuffer: 64 * MIB });
    if (run.status !== 0) throw Error(`the assembler refused ${name}: ${run.stderr.slice(-2000)}`);
    const bytes = readFileSync(join(dir, `${name}.wasm`));
    const p = { name, bytes, b64: bytes.toString('base64'), sha: sha256(bytes) };
    assembled.set(`${name}\n${text}`, p);
    return p;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export type LogicPlanted = 'occurrences_drop_offset' | 'occurrence_offset_clamped';
const LOGIC = 'deep-logic';

function parseLines(stdout: string): JsonValue[] {
  return stdout.split('\n').filter((l) => l !== '').map((l) => { try { return JSON.parse(l) as JsonValue; } catch { return l; } });
}
export function runLogic(calls: JsonObject[], planted?: LogicPlanted): JsonObject[] {
  const what = `${LOGIC}${planted ? ` --planted ${planted}` : ''} on ${process.platform}/${process.arch}`;
  const run = spawnSync(binOf(LOGIC), planted ? ['--planted', planted] : [], { cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 2048 * MIB, timeout: 3_600_000, killSignal: 'SIGKILL' });
  const code = (run.error as NodeJS.ErrnoException | undefined)?.code;
  expect(code === 'ETIMEDOUT', `${what} finished within its timeout`).toBe(false);
  if (run.error && code !== 'EPIPE') throw Error(`${what}: ${run.error.message}`);
  const stdout = run.stdout ?? '';
  expect(run.status, `${what} exits 0 (${run.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = parseLines(stdout);
  expect(lines.length, `${what}: one reply per call (stdout: ${stdout.slice(0, 600)})`).toBe(calls.length);
  return lines.map((l, i) => obj(l, `${what}: reply ${i} (to ${show(calls[i]).slice(0, 160)})`));
}

export type FieldType = 'bool' | 'i32' | 'f64' | 'vec2' | 'vec3';
export type Emits = Record<string, { fields: Record<string, FieldType>; max_per_step?: number; offset?: boolean }>;
export interface ItemSpec { program: Program; emits: Emits }
export function piece(seed: number, items: Record<string, ItemSpec>): JsonObject {
  const assets: JsonObject = {};
  const out: JsonObject = {};
  for (const [id, spec] of Object.entries(items)) {
    assets[spec.program.sha] = spec.program.b64;
    out[id] = { kind: 'logic@1', params: { program: spec.program.sha, step_rate: 60, emits: spec.emits as unknown as JsonObject } };
  }
  return { seed, items: out, assets };
}
export const bakeCall = (p: JsonObject, steps: number): JsonObject => ({ call: 'bake', piece: p, track: [], steps });

export interface Row { step: number; t: number; kind: string; a: number; b: number; fields: JsonObject }
export const rowText = (r: Row): string => `step ${r.step} t ${r.t} ${r.kind} a ${r.a} b ${r.b} ${JSON.stringify(r.fields)}`;
export interface Bake { traps: JsonObject[]; occurrences: Record<string, Row[]> }
export function bakeOf(reply: JsonObject, what: string): Bake {
  expect(reply['ok'], `${what} baked the piece (ok: true): ${show(reply)}`).toBe(true);
  const lists = obj(reply['occurrences'], `${what}.occurrences (each logic item's occurrence list)`);
  return {
    traps: arr(reply['traps'] ?? [], `${what}.traps`).map((t, i) => obj(t, `${what}.traps[${i}]`)),
    occurrences: Object.fromEntries(Object.entries(lists).filter(([, list]) => list !== null).map(([id, list]) => [id, arr(list, `${what}.occurrences.${id}`).map((x, i) => {
      const w = `${what}.occurrences.${id}[${i}]`;
      const o = obj(x, w);
      return { step: int(o['step'], `${w}.step`), t: int(o['t'], `${w}.t`), kind: str(o['kind'], `${w}.kind`), a: int(o['a'], `${w}.a`), b: int(o['b'], `${w}.b`), fields: obj(o['fields'], `${w}.fields`) };
    })])),
  };
}

export type ShowPlanted =
  | 'occurrences_drop_offset' | 'spawn_offsets_from_live_clock' | 'spawn_starts_at_occurrence' | 'quantize_adds_rounded_lengths'
  | 'air_cutoff_linear_in_hz' | 'air_dulls_voice_behind' | 'air_filter_restarts_at_seek' | 'spawn_requantizes_each_block'
  | 'ends_never_ends' | 'ends_fade_from_occurrence' | 'enter_same_position_at_zero' | 'ends_starts_both' | 'seek_restores_only_new_voice';
const SHOW = 'deep-show';

export interface Shown { replies: JsonObject[]; ms: number }
export function runShowTimed(evidence: string, calls: JsonObject[], what: string, planted?: ShowPlanted): Shown {
  const tag = planted ? `${what} (planted ${planted})` : what;
  const bin = binOf(SHOW);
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
export interface Voice { spawn: string; occurrence: number; start: number; end: number }
export interface Mix { segments: SegmentReply[]; voices: Voice[]; raw: JsonObject }
export function mixOf(reply: JsonObject, segments: Segment[], what: string): Mix {
  const m = obj(reply['mix'], `${what}: mix (the reply was ${show(reply, 900)})`);
  expect(int(m['sample_rate'], `${what}: mix.sample_rate`), `${what}: mix.sample_rate is 48,000 Hz`).toBe(RATE);
  const segs = arr(m['segments'], `${what}: mix.segments`);
  expect(segs.length, `${what}: one segment reply per segment asked`).toBe(segments.length);
  return {
    segments: segs.map((v, i) => {
      const w = `${what}: mix.segments[${i}]`;
      const g = obj(v, w);
      expect([g['from'], g['to']], `${w}: the segment asked`).toEqual([segments[i]!.from, segments[i]!.to]);
      const first = int(g['first'], `${w}.first`);
      expect(first, `${w}.first is the first sample at or after its from`).toBe(sampleAt(segments[i]!.from));
      return { from: segments[i]!.from, to: segments[i]!.to, first, frames: int(g['frames'], `${w}.frames`), channels: int(g['channels'], `${w}.channels`), sha256: str(g['sha256'], `${w}.sha256`), wav: segments[i]!.write ? str(g['wav'], `${w}.wav (asked with write: true)`) : null };
    }),
    voices: arr(m['voices'] ?? [], `${what}: mix.voices`).map((v, i) => {
      const w = `${what}: mix.voices[${i}]`;
      const o = obj(v, w);
      return { spawn: str(o['spawn'], `${w}.spawn`), occurrence: int(o['occurrence'], `${w}.occurrence`), start: int(o['start'], `${w}.start`), end: int(o['end'], `${w}.end`) };
    }),
    raw: m,
  };
}
export const voiceText = (v: Voice): string => `spawn ${v.spawn} occurrence ${v.occurrence} start ${flicks(v.start)} end ${flicks(v.end)}`;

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
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-293-')); made.push(d); return d; };
}

export function tone(hz: number, frames: number, amp: number): Float32Array {
  const x = new Float32Array(frames);
  for (let i = 0; i < frames; i++) x[i] = amp * Math.cos((2 * Math.PI * hz * i) / RATE);
  return x;
}
export function noise(seed: number, frames: number, amp: number): Float32Array {
  const x = new Float32Array(frames);
  let s = seed >>> 0 || 1;
  for (let i = 0; i < frames; i++) {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    x[i] = amp * (s / 2 ** 31 - 1);
  }
  return x;
}
export function joined(parts: Float32Array[]): Float32Array {
  const x = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { x.set(p, at); at += p.length; }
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
  let fmt: { tag: number; nch: number; rate: number; bits: number } | null = null; let data: Buffer | null = null;
  for (let o = 12; o + 8 <= bytes.length;) {
    const id = bytes.toString('ascii', o, o + 4); const size = bytes.readUInt32LE(o + 4); const body = bytes.subarray(o + 8, Math.min(bytes.length, o + 8 + size));
    if (id === 'fmt ') { let tag = body.readUInt16LE(0); if (tag === 0xfffe && body.length >= 26) tag = body.readUInt16LE(24); fmt = { tag, nch: body.readUInt16LE(2), rate: body.readUInt32LE(4), bits: body.readUInt16LE(14) }; } else if (id === 'data') data = body;
    o += 8 + size + (size % 2);
  }
  expect(fmt !== null && data !== null, `${what} has fmt and data chunks`).toBe(true);
  const { tag, nch, rate, bits } = fmt!;
  expect((tag === 3 && bits === 32) || (tag === 1 && bits === 16), `${what} is float 32-bit or PCM 16-bit, got format ${tag} at ${bits} bits`).toBe(true);
  const width = bits / 8; const frames = Math.floor(data!.length / (width * nch));
  const channels = Array.from({ length: nch }, () => new Float32Array(frames));
  for (let i = 0; i < frames; i++) for (let c = 0; c < nch; c++) { const o = (i * nch + c) * width; channels[c]![i] = tag === 3 ? data!.readFloatLE(o) : data!.readInt16LE(o) / 32768; }
  return { rate, channels, float: tag === 3 };
}
export interface Asset { sha: string; samples: Float32Array }
export function asset(evidence: string, samples: Float32Array): Asset {
  const bytes = encodeWav16(samples);
  return { sha: putEvidence(evidence, bytes), samples: decodeWav(bytes, 'the test asset').channels[0]! };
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
  expect(wav.rate, `${what}: the WAV's sample rate`).toBe(RATE);
  expect(wav.channels.length, `${what}: the WAV's channel count is the reply's`).toBe(g.channels);
  expect(wav.channels[0]!.length, `${what}: the WAV holds the reply's frames`).toBe(g.frames);
  const p = { first: g.first, frames: g.frames, channels: wav.channels };
  expect(sha256(f32le(p, g.first, g.first + g.frames)), `${what}: the WAV's samples, interleaved f32le, hash to the reply's sha256`).toBe(g.sha256);
  return p;
}
export const SILENCE = 2 ** -20;
export function fit(p: Pcm, ch: number, from: number, to: number, model: (n: number) => number): { k: number; residual: number } {
  let xy = 0, xx = 0, yy = 0;
  for (let n = from; n < to; n++) { const y = p.channels[ch]![n - p.first]!; const x = model(n); xy += x * y; xx += x * x; yy += y * y; }
  const k = xx > 0 ? xy / xx : 0;
  let rr = 0;
  for (let n = from; n < to; n++) { const e = p.channels[ch]![n - p.first]! - k * model(n); rr += e * e; }
  return { k, residual: yy > 0 ? Math.sqrt(rr / yy) : (rr > 0 ? Infinity : 0) };
}
export function peak(p: Pcm, from: number, to: number, channels: number[] = p.channels.map((_, c) => c)): number {
  let m = 0;
  for (const c of channels) for (let n = from; n < to; n++) m = Math.max(m, Math.abs(p.channels[c]![n - p.first]!));
  return m;
}
export function power(p: Pcm, from: number, to: number): number {
  let sum = 0;
  for (const c of p.channels) for (let n = from; n < to; n++) sum += c[n - p.first]! ** 2;
  return sum / (to - from);
}
export function sineAmplitude(at: (n: number) => number, from: number, to: number, hz: number): number {
  const w = (2 * Math.PI * hz) / RATE;
  let cc = 0, ss = 0, cs = 0, yc = 0, ys = 0;
  for (let n = from; n < to; n++) {
    const c = Math.cos(w * n); const s = Math.sin(w * n); const y = at(n);
    cc += c * c; ss += s * s; cs += c * s; yc += y * c; ys += y * s;
  }
  const det = cc * ss - cs * cs;
  const a = (yc * ss - ys * cs) / det; const b = (ys * cc - yc * cs) / det;
  return Math.hypot(a, b);
}
export const channelAt = (p: Pcm, ch: number) => (n: number): number => p.channels[ch]![n - p.first]!;
export function minus(a: Pcm, b: Pcm): Pcm {
  expect([b.first, b.frames, b.channels.length], 'the two mixes cover the same samples').toEqual([a.first, a.frames, a.channels.length]);
  return { first: a.first, frames: a.frames, channels: a.channels.map((c, k) => c.map((x, i) => x - b.channels[k]![i]!)) };
}
export function firstDifference(a: Pcm, b: Pcm, from: number, to: number): number | null {
  for (let n = from; n < to; n++) {
    for (let c = 0; c < a.channels.length; c++) if (!Object.is(a.channels[c]![n - a.first], b.channels[c]![n - b.first])) return n;
  }
  return null;
}
export const blockOf = (sample: number): number => Math.floor(sample / BLOCK);
export function firstSampleThatDiffers(straight: Pcm, seeked: SegmentReply, pcm: Pcm): number | null {
  const [from, to] = [seeked.first, seeked.first + seeked.frames];
  if (seeked.sha256 === sha256(f32le(straight, from, to))) return null;
  return firstDifference(straight, pcm, from, to) ?? from;
}
export const inBlock = (sample: number): string => `${atSample(sample)}, in block ${blockOf(sample)} (128 samples a block)`;

export interface Load { start: number; end: number }
interface Judged { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason?: string }
interface Benchmark {
  validateBudgets(current: unknown, base: unknown): void;
  fingerprint(): Record<string, unknown>;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[] }): Judged;
}
export const benchmark = (): Promise<Benchmark> => import(join(REPO, 'scripts', 'benchmark.mjs')) as Promise<Benchmark>;
export function fiveAfterWarmUp(once: () => number): { runs: number[]; loads: Load[] } {
  const runs: number[] = [];
  const loads: Load[] = [];
  for (let r = 0; r < 6; r++) {
    const start = loadavg()[0]!;
    const ms = once();
    if (r > 0) { runs.push(ms); loads.push({ start, end: loadavg()[0]! }); }
  }
  return { runs, loads };
}
export async function recordReading(tag: string, what: string, estimateMs: number, wholeMs: number, runs: number[], loads: Load[]): Promise<void> {
  const { fingerprint, judgeLimit } = await benchmark();
  const machine = fingerprint();
  const readable = judgeLimit({ limit: Number.MAX_SAFE_INTEGER, runs, fingerprint: machine, loads });
  const against = judgeLimit({ limit: estimateMs, runs, fingerprint: machine, loads });
  const median = [...runs].sort((x, y) => x - y)[2]!;
  const reading = `${what}: ${runs.map((ms) => ms.toFixed(0)).join(', ')} ms, a median of ${median.toFixed(0)} ms, ${((100 * median) / wholeMs).toFixed(1)}% of one core, against the estimate of ${((100 * estimateMs) / wholeMs).toFixed(0)}% (${estimateMs} ms); loads ${loads.map((l) => `${l.start.toFixed(1)} to ${l.end.toFixed(1)}`).join(', ')} on ${String(machine['model'])} macOS ${String(machine['macosBuild'])}`;
  console.log(`${tag} reading: ${reading}; against the estimate: ${against.status}`);
  expect(readable.status, reading).not.toBe('BLOCKED');
  if (readable.status !== 'PASS') inconclusive(`${reading}: ${readable.reason ?? readable.status}`);
}
