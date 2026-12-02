import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, expect, vi } from 'vitest';
import { scenarioOf, type Planted, type Stage } from './fixtures.ts';
import { RATE, type Bake, type JsonObject, type JsonValue, type Kept, type Row, type State, type V3, type Voice } from './judges.ts';

export * from './judges.ts';
export * from './fixtures.ts';

vi.setConfig({ testTimeout: 3_600_000, hookTimeout: 7_200_000 });

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const TIMEOUT = 3_600_000;

export function isObject(v: JsonValue | undefined): v is JsonObject {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
export const brief = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${brief(v, 600)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${brief(v, 600)}`).toBe(true);
  return v as JsonValue[];
}
export function num(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a finite number, got ${brief(v)}`).toBe(true);
  return v as number;
}
export function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string, got ${brief(v, 600)}`).toBe('string');
  return v as string;
}
export const vecOr = (v: JsonValue | undefined): V3 | null =>
  Array.isArray(v) && v.length >= 3 && v.slice(0, 3).every((x) => typeof x === 'number') ? [v[0] as number, v[1] as number, v[2] as number] : null;
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
const SHA = /^[0-9a-f]{64}$/;

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 12).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], names: readonly (string | RegExp)[], what: string): void {
  expect(failures.length, `${what} fails the check the work passes`).toBeGreaterThan(0);
  const text = failures.join('\n');
  for (const n of names) expect(typeof n === 'string' ? text.includes(n) : n.test(text), `${what}'s failure names ${String(n)}: ${text.slice(0, 1200)}`).toBe(true);
}
export function inconclusive(reason: string): never {
  return expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function blocked(reason: string): never {
  return expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}

export type Bin = 'deep-show' | 'deep-physics';
const BUILD: Record<Bin, string[]> = {
  'deep-show': ['build', '--locked', '-p', 'deep-show', '--bin', 'deep-show'],
  'deep-physics': ['build', '--locked', '--bin', 'deep-physics'],
};
const TOOLCHAIN = join(homedir(), '.rustup', 'toolchains', '1.99.1-aarch64-apple-darwin', 'bin');
const RUSTUP = '/opt/homebrew/opt/rustup/bin';
const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));

export function useBins(bins: readonly Bin[]): (bin: Bin) => string {
  let dir = '';
  const made = new Map<Bin, { path: string; error: string; missing: boolean }>();
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-164-bin-'));
    const path = [...(existsSync(TOOLCHAIN) ? [TOOLCHAIN] : []), ...(existsSync(RUSTUP) ? [RUSTUP] : []), process.env['PATH'] ?? ''].join(delimiter);
    const env = { ...process.env, PATH: path, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
    for (const bin of bins) {
      const r = spawnSync('cargo', BUILD[bin], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
      if (r.error) { made.set(bin, { path: '', error: `cargo could not run: ${r.error.message}`, missing: true }); continue; }
      if (r.status !== 0) {
        const lines = (r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l));
        made.set(bin, { path: '', error: `cargo ${BUILD[bin].join(' ')} failed:\n${lines.join('\n').slice(-4000)}`, missing: false });
        continue;
      }
      const out = join(dir, bin);
      copyFileSync(join(targetDir(), 'debug', bin), out);
      made.set(bin, { path: out, error: '', missing: false });
    }
  }, 2 * TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return (bin: Bin): string => {
    const m = made.get(bin);
    if (!m) throw Error(`the file didn't list ${bin} in useBins`);
    if (m.missing) blocked(m.error);
    expect(m.error, `the binary builds: cargo ${BUILD[bin].join(' ')}`).toBe('');
    return m.path;
  };
}
export function useFolders(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-164-')); made.push(d); return d; };
}

function answerOf(r: ReturnType<typeof spawnSync>, label: string, calls: number): JsonObject[] {
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${label} did not finish within 3,000 s`);
  if (r.error && (r.error as NodeJS.ErrnoException).code !== 'EPIPE') throw Error(`${label}: ${r.error.message}`);
  const stdout = String(r.stdout ?? '');
  expect(r.status, `${label} exits 0 (${r.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 1500)}; stderr: ${String(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${label}: one output line`).toBe(1);
  let parsed: JsonValue;
  try { parsed = JSON.parse(lines[0]!) as JsonValue; } catch { return expect.fail(`${label}: its line is JSON: ${lines[0]!.slice(0, 1500)}`); }
  const out = obj(parsed, `${label}: the answer`);
  expect(out['ok'], `${label} accepted the scenario: ${brief(out, 3000)}`).toBe(true);
  const replies = arr(out['replies'], `${label}: replies`).map((v, i) => obj(v, `${label}: replies[${i}]`));
  expect(replies.length, `${label}: one reply per call`).toBe(calls);
  return replies;
}
export function runShow(bin: string, evidence: string, stage: Stage, calls: JsonObject[], args: readonly string[] = []): JsonObject[] {
  const label = `deep-show run${args.length ? ` ${args.join(' ')}` : ''}${stage.planted ? ` (planted ${stage.planted})` : ''}`;
  const r = spawnSync(bin, ['run', ...args], { cwd: REPO, input: `${JSON.stringify(scenarioOf(evidence, stage, calls))}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 * 1024, timeout: 3_000_000, killSignal: 'SIGKILL' });
  return answerOf(r, label, calls.length);
}
export function runMix(bin: string, evidence: string, calls: JsonObject[], extra: { planted?: Planted; jobs?: JsonObject[] } = {}): JsonObject[] {
  const label = `deep-show run (${calls.map((c) => String(c['call'])).join(', ')}${extra.planted ? `, planted ${extra.planted}` : ''})`;
  const scenario: JsonObject = { evidence, ...(extra.planted ? { planted: extra.planted } : {}), ...(extra.jobs ? { jobs: extra.jobs } : {}), calls };
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 * 1024, timeout: 3_000_000, killSignal: 'SIGKILL' });
  return answerOf(r, label, calls.length);
}
export function runPhysics(bin: string, calls: JsonObject[]): JsonObject[] {
  const label = `deep-physics (${calls.map((c) => String(c['call'])).join(', ')})`;
  const r = spawnSync(bin, [], { cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 * 1024, timeout: 3_000_000, killSignal: 'SIGKILL' });
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${label} did not finish within 3,000 s`);
  if (r.error) throw Error(`${label}: ${r.error.message}`);
  expect(r.status, `${label} exits 0; stdout: ${(r.stdout ?? '').slice(0, 1000)}; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${label}: one reply per call`).toBe(calls.length);
  return lines.map((l, i) => obj(JSON.parse(l) as JsonValue, `${label}: reply ${i}`));
}

export function issuesOf(reply: JsonObject): JsonObject[] {
  const own = Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : [];
  const rows = Array.isArray(reply['requirements']) ? reply['requirements'].filter(isObject).flatMap((r) => (Array.isArray(r['issues']) ? r['issues'].filter(isObject) : [])) : [];
  return [...own, ...rows];
}
export function presentedFailures(reply: JsonObject): string[] {
  const notices = Array.isArray(reply['notices']) ? reply['notices'].filter(isObject) : [];
  const issues = Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : [];
  return [
    ...[...notices, ...issues].filter((n) => n['code'] === 'unknown_kind').map((n) => `an item is skipped as a kind the build doesn't know: ${brief(n, 600)}`),
    ...issues.filter((i) => i['severity'] === 'error').map((i) => `the check raises an error: ${brief(i, 600)}`),
    ...(reply['outcome'] === 'presented' ? [] : [`the show's outcome is ${brief(reply['outcome'])}, not presented: ${brief(reply, 1200)}`]),
  ];
}
export const presented = (reply: JsonObject, what: string): void => none(presentedFailures(reply), `${what} is presented`);

export function valuesOf(reply: JsonObject, what: string): JsonObject {
  expect(reply['outcome'], `${what}: the frame is evaluated: ${brief(reply, 800)}`).toBe('evaluated');
  return obj(reply['values'], `${what}: values`);
}
export const placeOf = (reply: JsonObject, path: string, what: string): V3 | null => vecOr(valuesOf(reply, what)[path]);
export function numberShown(text: JsonValue | undefined): number | null {
  if (typeof text !== 'string') return null;
  const found = text.match(/-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?/g) ?? [];
  return found.length === 1 ? Number(found[0]) : null;
}
export function columnOf(v: JsonValue | undefined): number[] | null {
  if (Array.isArray(v)) return v.every((x) => typeof x === 'number') ? (v as number[]) : null;
  if (!isObject(v) || typeof v['data'] !== 'string' || typeof v['dtype'] !== 'string') return null;
  const bytes = Buffer.from(v['data'], 'base64');
  const read: Record<string, [number, (o: number) => number]> = {
    f32: [4, (o) => bytes.readFloatLE(o)], f64: [8, (o) => bytes.readDoubleLE(o)], i32: [4, (o) => bytes.readInt32LE(o)], u32: [4, (o) => bytes.readUInt32LE(o)],
    i64: [8, (o) => Number(bytes.readBigInt64LE(o))], u16: [2, (o) => bytes.readUInt16LE(o)], u8: [1, (o) => bytes.readUInt8(o)],
  };
  const how = read[v['dtype']];
  if (!how) return null;
  return Array.from({ length: Math.floor(bytes.length / how[0]) }, (_, i) => how[1](i * how[0]));
}

function stateOf(v: JsonValue | undefined, what: string): State {
  const s = obj(v, what);
  const pos = vecOr(s['pos']);
  const linear = vecOr(s['linear']);
  expect(pos !== null && linear !== null, `${what} holds pos and linear: ${brief(s, 300)}`).toBe(true);
  return { pos: pos!, linear: linear! };
}
function rowOf(v: JsonValue, what: string): Row {
  const r = obj(v, what);
  return {
    step: num(r['step'], `${what}.step`), kind: str(r['kind'], `${what}.kind`), a: str(r['a'], `${what}.a`), b: typeof r['b'] === 'string' ? r['b'] : null,
    point: vecOr(r['point']), speed: typeof r['speed'] === 'number' ? r['speed'] : null, tags: Array.isArray(r['tags']) ? r['tags'].filter((t): t is string => typeof t === 'string') : [],
  };
}
export function keptOf(reply: JsonObject, what: string): Kept[] {
  expect(reply['ok'], `${what}: the bake answers: ${brief(reply, 1200)}`).toBe(true);
  return arr(reply['inputs'], `${what}: the entries the bake keeps`).map((v, i) => {
    const o = obj(v, `${what}: inputs[${i}]`);
    return { step: num(o['step'], `${what}: inputs[${i}].step`), kind: String(o['kind']), target: String(o['target']), input: String(o['input']), from: String(o['from']), data: isObject(o['data']) ? o['data'] : {} };
  });
}
export function bakeOf(reply: JsonObject, what: string): Bake {
  expect(reply['ok'], `${what}: the world bakes: ${brief(reply, 1200)}`).toBe(true);
  const hashes = arr(reply['step_hashes'], `${what}: step_hashes`).map((h, k) => str(h, `${what}: step_hashes[${k}]`));
  const bodies: Record<string, State[]> = {};
  for (const [id, states] of Object.entries(obj(reply['bodies'], `${what}: bodies`))) bodies[id] = arr(states, `${what}: bodies.${id}`).map((s, k) => stateOf(s, `${what}: bodies.${id}[${k}]`));
  const rows = arr(reply['occurrences'], `${what}: occurrences`).map((r, i) => rowOf(r, `${what}: occurrences[${i}]`));
  return { hashes, bodies, rows, kept: Array.isArray(reply['inputs']) ? keptOf(reply, what) : [] };
}
export function physicsBakeOf(reply: JsonObject, what: string): Bake {
  return bakeOf({ ...reply, inputs: [] }, what);
}
export function appendedOf(reply: JsonObject, control: string, what: string): JsonObject[] {
  return arr(reply['appended'], `${what}: the entries the input appended (${brief(reply, 400)})`).map((e, i) => obj(e, `${what}: appended[${i}]`)).filter((e) => e['control'] === control);
}
export function entryTime(reply: JsonObject, control: string, what: string): number {
  const entries = appendedOf(reply, control, what);
  expect(entries.length, `${what}: the input writes one entry of ${control}`).toBe(1);
  return num(entries[0]!['t'], `${what}: the entry's t`);
}

export interface Judged { result: string; row: JsonObject | null; issues: JsonObject[] }
export function judgedOf(reply: JsonObject, kind: string, what: string): Judged {
  const rows = Array.isArray(reply['requirements']) ? reply['requirements'].filter(isObject) : [];
  const row = rows.find((r) => r['kind'] === kind) ?? rows[0] ?? null;
  expect(typeof reply['result'], `${what}: the verdict has a result: ${brief(reply, 800)}`).toBe('string');
  return { result: String(reply['result']), row, issues: row && Array.isArray(row['issues']) ? row['issues'].filter(isObject) : [] };
}
export function passedFailures(j: Judged, what: string): string[] {
  if (!j.row) return [`${what}: the verdict holds no row for the check`];
  const failures: string[] = [];
  if (j.row['result'] !== 'PASS') failures.push(`${what}: the check's row is ${String(j.row['result'])}, not PASS: ${brief(j.row, 1200)}`);
  const raised = j.issues.filter((i) => i['severity'] === 'error');
  if (raised.length) failures.push(`${what}: the check raises ${raised.map((i) => String(i['code'])).join(', ')}: ${brief(raised, 900)}`);
  return failures;
}

export function putAsset(evidence: string, bytes: Uint8Array): string {
  const sha = sha256(bytes);
  mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}
export function getAsset(evidence: string, sha: string, what: string): Uint8Array {
  expect(sha, `${what} is named by a SHA-256`).toMatch(SHA);
  const path = join(evidence, sha.slice(0, 2), sha.slice(2));
  expect(existsSync(path), `${what}: the evidence store holds ${sha}`).toBe(true);
  const bytes = new Uint8Array(readFileSync(path));
  expect(sha256(bytes), `${what}: the file hashes to its name`).toBe(sha);
  return bytes;
}

export function encodeWav(mono: Float32Array): Uint8Array {
  const data = mono.length * 2;
  const b = Buffer.alloc(44 + data);
  b.write('RIFF', 0, 'ascii'); b.writeUInt32LE(36 + data, 4); b.write('WAVE', 8, 'ascii');
  b.write('fmt ', 12, 'ascii'); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36, 'ascii'); b.writeUInt32LE(data, 40);
  mono.forEach((x, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x)) * 32767), 44 + 2 * i));
  return new Uint8Array(b);
}
export interface Pcm { first: number; frames: number; channels: Float32Array[] }
function decodeWav(bytes: Uint8Array, what: string): { rate: number; channels: Float32Array[]; float: boolean } {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  expect(b.length >= 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WAVE', `${what} is a RIFF WAVE file`).toBe(true);
  let fmt: { tag: number; nch: number; rate: number; bits: number } | null = null;
  let data: Buffer | null = null;
  for (let o = 12; o + 8 <= b.length;) {
    const id = b.toString('ascii', o, o + 4);
    const size = b.readUInt32LE(o + 4);
    const body = b.subarray(o + 8, Math.min(b.length, o + 8 + size));
    if (id === 'fmt ') {
      let tag = body.readUInt16LE(0);
      if (tag === 0xfffe && body.length >= 26) tag = body.readUInt16LE(24);
      fmt = { tag, nch: body.readUInt16LE(2), rate: body.readUInt32LE(4), bits: body.readUInt16LE(14) };
    } else if (id === 'data') data = body;
    o += 8 + size + (size % 2);
  }
  expect(fmt !== null && data !== null, `${what} has a fmt and a data chunk`).toBe(true);
  const { tag, nch, rate, bits } = fmt!;
  expect(tag === 3 && bits === 32, `${what} is IEEE float 32-bit, the mix's own samples (format ${tag} at ${bits} bits)`).toBe(true);
  const frames = Math.floor(data!.length / (4 * nch));
  const channels = Array.from({ length: nch }, () => new Float32Array(frames));
  for (let i = 0; i < frames; i++) for (let c = 0; c < nch; c++) channels[c]![i] = data!.readFloatLE((i * nch + c) * 4);
  return { rate, channels, float: true };
}
export interface Mix { segments: JsonObject[]; voices: Voice[]; raw: JsonObject }
export function mixOf(reply: JsonObject, count: number, what: string): Mix {
  expect(reply['code'], `${what}: media_mix answers a mix, not a refusal: ${brief(reply, 1500)}`).toBeUndefined();
  expect(reply['state'], `${what}: the mix isn't BLOCKED: ${brief(reply, 1500)}`).toBeUndefined();
  const m = obj(reply['mix'], `${what}: mix (${brief(reply, 600)})`);
  const segments = arr(m['segments'], `${what}: mix.segments`).map((s, i) => obj(s, `${what}: mix.segments[${i}]`));
  expect(segments.length, `${what}: one segment reply per segment asked`).toBe(count);
  const list = m['voices'] ?? reply['voices'];
  const voices = arr(list, `${what}: voices`).map((v, i): Voice => {
    const o = obj(v, `${what}: voices[${i}]`);
    return {
      spawn: str(o['spawn'], `${what}: voices[${i}].spawn`), occurrence: num(o['occurrence'], `${what}: voices[${i}].occurrence`), start: num(o['start'], `${what}: voices[${i}].start`),
      job: typeof o['job'] === 'string' ? o['job'] : null, output: typeof o['output'] === 'string' ? o['output'] : null,
    };
  });
  return { segments, voices, raw: reply };
}
export function pcmOf(evidence: string, segment: JsonObject, what: string): Pcm {
  const wav = decodeWav(getAsset(evidence, str(segment['wav'], `${what}: the segment's wav (asked with write: true)`), `${what}: the WAV`), `${what}: the WAV`);
  expect(wav.rate, `${what}: the WAV's sample rate`).toBe(RATE);
  expect(wav.channels.length, `${what}: the mix is stereo`).toBe(2);
  const first = num(segment['first'], `${what}: the segment's first sample`);
  const frames = num(segment['frames'], `${what}: the segment's frames`);
  expect(wav.channels[0]!.length, `${what}: the WAV holds the segment's frames`).toBe(frames);
  const b = Buffer.alloc(frames * 8);
  for (let i = 0; i < frames; i++) { b.writeFloatLE(wav.channels[0]![i]!, 8 * i); b.writeFloatLE(wav.channels[1]![i]!, 8 * i + 4); }
  expect(sha256(b), `${what}: the WAV's samples, interleaved f32le, hash to the segment's sha256`).toBe(segment['sha256']);
  return { first, frames, channels: wav.channels };
}
export function firstDifference(a: Pcm, b: Pcm, from: number, to: number): number | null {
  for (let s = from; s < to; s++) for (let c = 0; c < 2; c++) if (!Object.is(a.channels[c]![s - a.first], b.channels[c]![s - b.first])) return s;
  return null;
}

function canonical(v: JsonValue): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (isObject(v)) return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k]!)}`).join(',')}}`;
  return JSON.stringify(v);
}
export const jobKey = (request: JsonObject): string =>
  sha256(canonical({ kind: request['kind'] ?? null, tool: request['tool'] ?? null, params: request['params'] ?? null, inputs: {} }));
export const VARIANTS: string[] = [1, 2, 3].flatMap((l) => [1, 2, 3, 4].map((r) => `l${l}r${r}`));
export function doneJob(evidence: string, request: JsonObject, variant: (name: string, index: number) => Float32Array): JsonObject {
  const outputs: JsonObject = {};
  VARIANTS.forEach((name, i) => { outputs[name] = { sha256: putAsset(evidence, encodeWav(variant(name, i))) }; });
  return { status: 'done', outputs, receipt: { cache: 'miss', key: jobKey(request) } };
}
export const FOLEY_DIR = join(REPO, 'packs', 'foley-1.0.0');

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, body: Uint8Array): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0); head.write(type, 4, 'ascii');
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, tail]);
}
export interface Image { width: number; height: number; rgba: Uint8Array }
export function decodePng(bytes: Uint8Array, what: string): Image {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  expect(b.subarray(0, 8).toString('latin1'), `${what} is a PNG`).toBe('\x89PNG\r\n\x1a\n');
  let width = 0, height = 0, depth = 0, color = 0;
  const idat: Buffer[] = [];
  for (let o = 8; o + 12 <= b.length;) {
    const size = b.readUInt32BE(o);
    const type = b.toString('ascii', o + 4, o + 8);
    const body = b.subarray(o + 8, o + 8 + size);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; }
    if (type === 'IDAT') idat.push(body);
    o += 12 + size;
  }
  expect(depth === 8 && (color === 6 || color === 2), `${what} is 8-bit RGB or RGBA (depth ${depth}, colour type ${color})`).toBe(true);
  const n = color === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(idat));
  const rgba = new Uint8Array(width * height * 4);
  const line = new Uint8Array(width * n);
  const prior = new Uint8Array(width * n);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (width * n + 1)]!;
    for (let i = 0; i < width * n; i++) {
      const x = raw[y * (width * n + 1) + 1 + i]!;
      const a = i >= n ? line[i - n]! : 0;
      const up = prior[i]!;
      const c = i >= n ? prior[i - n]! : 0;
      const p = a + up - c;
      const paeth = Math.abs(p - a) <= Math.abs(p - up) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - up) <= Math.abs(p - c) ? up : c;
      line[i] = (x + [0, a, up, (a + up) >> 1, paeth][filter]!) & 0xff;
    }
    for (let x = 0; x < width; x++) {
      rgba[(y * width + x) * 4] = line[x * n]!; rgba[(y * width + x) * 4 + 1] = line[x * n + 1]!; rgba[(y * width + x) * 4 + 2] = line[x * n + 2]!;
      rgba[(y * width + x) * 4 + 3] = n === 4 ? line[x * n + 3]! : 255;
    }
    prior.set(line);
  }
  return { width, height, rgba };
}
export function encodeApng(frames: readonly Image[], fps: number): Buffer {
  const { width, height } = frames[0]!;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  const actl = Buffer.alloc(8);
  actl.writeUInt32BE(frames.length, 0);
  const parts: Buffer[] = [Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', ihdr), chunk('acTL', actl)];
  let seq = 0;
  frames.forEach((f, k) => {
    const fctl = Buffer.alloc(26);
    fctl.writeUInt32BE(seq++, 0); fctl.writeUInt32BE(width, 4); fctl.writeUInt32BE(height, 8); fctl.writeUInt16BE(1, 20); fctl.writeUInt16BE(fps, 22);
    parts.push(chunk('fcTL', fctl));
    const raw = Buffer.alloc(height * (width * 4 + 1));
    for (let y = 0; y < height; y++) Buffer.from(f.rgba.buffer, f.rgba.byteOffset + y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1);
    const packed = deflateSync(raw);
    if (k === 0) parts.push(chunk('IDAT', packed));
    else { const head = Buffer.alloc(4); head.writeUInt32BE(seq++, 0); parts.push(chunk('fdAT', Buffer.concat([head, packed]))); }
  });
  parts.push(chunk('IEND', new Uint8Array(0)));
  return Buffer.concat(parts);
}
