import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const SHOW = 'deep-show';
const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);
const targetOf = (env: NodeJS.ProcessEnv): string => (env['CARGO_TARGET_DIR'] ? resolve(REPO, env['CARGO_TARGET_DIR']) : join(REPO, 'target'));

export const REFUSED_EXIT = 2;
export const SLOW = 3_600_000;

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const show = (v: JsonValue | undefined, n = 1500): string => JSON.stringify(v)?.slice(0, n) ?? 'undefined';
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${show(v)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${show(v)}`).toBe(true);
  return v as JsonValue[];
}
export function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string, got ${show(v)}`).toBe('string');
  return v as string;
}
export function int(v: JsonValue | undefined, what: string): number {
  expect(Number.isSafeInteger(v), `${what} is a whole number, got ${show(v)}`).toBe(true);
  return v as number;
}
export const strs = (v: JsonValue | undefined, what: string): string[] => arr(v, what).map((x, i) => str(x, `${what}[${i}]`));
const hex = (v: JsonValue | undefined, what: string): string => {
  const s = str(v, what);
  expect(/^[0-9a-f]{64}$/.test(s), `${what} is a SHA-256 in lower-case hex: ${s}`).toBe(true);
  return s;
};

export type Feature = 'full' | 'core' | 'test-core-motion-media';
export type Build = Feature[];
export const FILM2D: Build = ['core', 'test-core-motion-media'];
export const FULL: Build = ['full'];

function buildTo(features: Build, to: string): string {
  const args = ['build', '--locked', '--bin', SHOW, '--no-default-features', '--features', features.join(',')];
  const r = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: process.env });
  if (r.error) return `cargo could not run: ${r.error.message}`;
  if (r.status !== 0) return `cargo ${args.join(' ')} failed:\n${r.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download/.test(l)).join('\n').slice(0, 4000)}`;
  copyFileSync(join(targetOf(process.env), 'debug', exe(SHOW)), to);
  return '';
}

export function useBuilds(builds: readonly Build[]): { bin: (b: Build) => string } {
  let dir = '';
  const made = new Map<string, { bin: string; error: string }>();
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-1821-bins-'));
    for (const b of builds) {
      const name = b.join('+');
      if (made.has(name)) continue;
      const bin = join(dir, `${SHOW}-${name}`);
      made.set(name, { bin, error: buildTo(b, bin) });
    }
  }, SLOW);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return {
    bin(b: Build): string {
      const e = made.get(b.join('+'));
      if (!e) throw Error(`the file didn't list the build ${b.join(',')} in useBuilds`);
      expect(e.error, `the binary builds: ${SHOW} with features ${b.join(',')}`).toBe('');
      return e.bin;
    },
  };
}

export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-1821-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

interface Started { status: number | null; signal: string | null; timedOut: boolean; lines: JsonValue[]; stdout: string; stderr: string }
function start(bin: string, args: string[], inputs: JsonValue[]): Started {
  const r = spawnSync(bin, ['run', ...args], { cwd: REPO, input: inputs.map((v) => JSON.stringify(v)).join('\n') + '\n', encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: SLOW, killSignal: 'SIGKILL' });
  const timedOut = r.error !== undefined && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  if (r.error && !timedOut) throw Error(`${SHOW} run: ${r.error.message}`);
  const stdout = r.stdout ?? '';
  const lines = stdout.split('\n').filter((l) => l !== '').map((l) => { try { return JSON.parse(l) as JsonValue; } catch { return l; } });
  return { status: r.status, signal: r.signal, timedOut, lines, stdout, stderr: r.stderr ?? '' };
}

export function run(bin: string, sc: JsonObject, args: string[] = []): JsonObject[] {
  const s = start(bin, args, [sc]);
  expect(s.timedOut, `${SHOW} run finished within its timeout`).toBe(false);
  expect(s.status, `${SHOW} run ${args.join(' ')} starts and exits 0 (${s.signal ?? 'no signal'}); stdout: ${s.stdout.slice(0, 1500)}; stderr: ${s.stderr.slice(-1500)}`).toBe(0);
  expect(s.lines.length, `${SHOW} run: one output line per input line`).toBe(1);
  const out = obj(s.lines[0], `${SHOW} run: the answer`);
  expect(out['ok'], `${SHOW} run refused the scenario: ${show(out)}`).toBe(true);
  const replies = arr(out['replies'], 'run: replies').map((r, i) => obj(r, `run: replies[${i}]`));
  expect(replies.length, 'run: one reply per call').toBe(arr(sc['calls'], 'the calls').length);
  return replies;
}

export function startupRefusal(bin: string, args: string[]): { reason: string; modules: string[]; what: string; raw: JsonObject } {
  const s = start(bin, args, [{ evidence: tmpdir(), calls: [{ call: 'registry' }] }]);
  expect(s.timedOut, `${SHOW} run finished within its timeout`).toBe(false);
  expect(s.status, `${SHOW} run ${args.join(' ')} refuses to start (exit ${REFUSED_EXIT}); stdout: ${s.stdout.slice(0, 1500)}; stderr: ${s.stderr.slice(-1000)}`).toBe(REFUSED_EXIT);
  expect(s.lines.length, `the refusal is one JSON line, with no reply: ${s.stdout.slice(0, 1500)}`).toBe(1);
  const raw = obj(s.lines[0], 'the refusal line');
  expect([raw['ok'], raw['code']], `the line is the seal's refusal: ${show(raw)}`).toEqual([false, 'seal_refused']);
  return {
    reason: typeof raw['reason'] === 'string' ? raw['reason'] : '',
    modules: Array.isArray(raw['modules']) ? raw['modules'].map(String) : [],
    what: typeof raw['what'] === 'string' ? raw['what'] : '',
    raw,
  };
}

const YOU_PEER: JsonObject = { pid: 3002, start: 3_000 };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }];
export const DOC = '01JB1821F000000000000000001';

export function scenario(evidence: string, calls: JsonObject[]): JsonObject {
  return { evidence, sessions: {}, processes: PROCESSES, panels: { main: { rect: [0, 0, 640, 360] } }, docs: { [DOC]: { panel: 'main' } }, calls };
}

export const REGISTRY: JsonObject = { call: 'registry' };
export const SCHEDULE: JsonObject = { call: 'schedule' };
export const MANIFEST: JsonObject = { call: 'manifest' };

export const modulesOf = (reply: JsonObject): string[] => strs(reply['modules'], 'registry: modules');

export function interfaceModule(schedule: JsonObject, name: string): string {
  const all = obj(schedule['interfaces'], 'schedule: interfaces');
  return str(obj(all[name], `schedule: interfaces["${name}"] (it names ${Object.keys(all).join(', ')})`)['module'], `${name}.module`);
}

export function present(document: JsonObject): JsonObject {
  const payload = JSON.parse(JSON.stringify(document)) as JsonObject;
  delete payload['layers'];
  for (const item of Object.values(isObject(payload['items']) ? payload['items'] : {})) if (isObject(item)) delete item['layer'];
  return { call: 'deep show', peer: YOU_PEER, doc: DOC, document: payload, include: ['issues'] };
}
export function presentedErrors(reply: JsonObject): string[] {
  return arr(reply['issues'] ?? [], 'deep show: issues').filter((i) => isObject(i) && i['severity'] === 'error').map((i) => show(i, 400));
}

export const kitCall = (modules: string[]): JsonObject => ({ call: 'kit', sequences: 100, param_sets: 50, modules });

export interface KitCase { case: string; verdict: string; fixture: string | undefined; raw: JsonObject }
export interface KitPart { part: string; verdict: string; cases: KitCase[]; failures: JsonObject[] }
export interface KitModule { verdict: string; parts: KitPart[]; failures: JsonObject[] }
export function kitModule(reply: JsonObject, name: string): KitModule {
  const list = arr(reply['modules'], 'kit: modules').map((m, i) => obj(m, `kit: modules[${i}]`));
  const o = list.find((m) => m['module'] === name);
  expect(o, `the kit's report holds module ${name}; it holds ${list.map((m) => String(m['module'])).join(', ')}`).toBeDefined();
  const fl = (v: JsonValue | undefined, w: string): JsonObject[] => arr(v ?? [], w).map((f, j) => obj(f, `${w}[${j}]`));
  return {
    verdict: str(o!['verdict'], `${name}.verdict`), failures: fl(o!['failures'], `${name}.failures`),
    parts: arr(o!['parts'], `${name}.parts`).map((p, j) => {
      const po = obj(p, `${name}.parts[${j}]`);
      const part = str(po['part'], `${name}.parts[${j}].part`);
      return {
        part, verdict: str(po['verdict'], `${name}.${part}.verdict`), failures: fl(po['failures'], `${name}.${part}.failures`),
        cases: arr(po['cases'], `${name}.${part}.cases`).map((c, k) => {
          const co = obj(c, `${name}.${part}.cases[${k}]`);
          return { case: String(co['case']), verdict: str(co['verdict'], `${name}.${part}.cases[${k}].verdict`), fixture: typeof co['fixture'] === 'string' ? co['fixture'] : undefined, raw: co };
        }),
      };
    }),
  };
}
export const onFixture = (c: KitCase, name: string): boolean => c.fixture === name || c.case === name || c.case.startsWith(`${name}#`);

export function fixturesOf(manifest: JsonObject, module: string): JsonObject[] {
  return arr(manifest['fixtures'], 'manifest.fixtures').map((f, i) => obj(f, `manifest.fixtures[${i}]`)).filter((f) => f['module'] === module);
}

export const SEC = 705_600_000;
export const RATE = 48_000;
export const sampleAt = (t: number): number => Math.ceil((t * RATE) / SEC);

const sha256 = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');
export function putAsset(evidence: string, bytes: Uint8Array): string {
  const sha = sha256(bytes);
  mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}
function getAsset(evidence: string, sha: string, what: string): Uint8Array {
  const path = join(evidence, sha.slice(0, 2), sha.slice(2));
  expect(existsSync(path), `${what}: the evidence store holds ${sha}`).toBe(true);
  const bytes = new Uint8Array(readFileSync(path));
  expect(sha256(bytes), `${what}: the file hashes to its name`).toBe(sha);
  return bytes;
}

export function toneWav(): Uint8Array {
  const n = RATE;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0, 'ascii'); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8, 'ascii');
  b.write('fmt ', 12, 'ascii'); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36, 'ascii'); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(0.25 * 32767 * Math.sin((2 * Math.PI * 440 * i) / RATE)), 44 + i * 2);
  return new Uint8Array(b);
}

export interface Pcm { first: number; frames: number; channels: Float32Array[] }

function floatWav(bytes: Uint8Array, what: string): { rate: number; channels: Float32Array[] } {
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
  expect(fmt, `${what} has a fmt chunk`).not.toBeNull();
  expect(data, `${what} has a data chunk`).not.toBeNull();
  expect([fmt!.tag, fmt!.bits], `${what} is IEEE float 32-bit, the mix's own samples`).toEqual([3, 32]);
  const frames = Math.floor(data!.length / (4 * fmt!.nch));
  const channels = Array.from({ length: fmt!.nch }, () => new Float32Array(frames));
  for (let i = 0; i < frames; i++) for (let c = 0; c < fmt!.nch; c++) channels[c]![i] = data!.readFloatLE((i * fmt!.nch + c) * 4);
  return { rate: fmt!.rate, channels };
}

function interleavedSha(chs: Float32Array[]): string {
  const frames = chs[0]?.length ?? 0;
  const b = Buffer.alloc(frames * chs.length * 4);
  let o = 0;
  for (let i = 0; i < frames; i++) for (const c of chs) { b.writeFloatLE(c[i]!, o); o += 4; }
  return sha256(new Uint8Array(b));
}

export function power(p: Pcm, from: number, to: number): number {
  const a = Math.round(from * RATE) - p.first;
  const z = Math.round(to * RATE) - p.first;
  let s = 0;
  for (let n = a; n < z; n++) for (const c of p.channels) { const v = c[n]!; s += v * v; }
  return s / (z - a);
}
export function loudest(p: Pcm, from: number, to: number): number {
  const a = Math.round(from * RATE) - p.first;
  const z = Math.round(to * RATE) - p.first;
  let m = 0;
  for (let n = a; n < z; n++) for (const c of p.channels) m = Math.max(m, Math.abs(c[n]!));
  return m;
}

export const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #1821 acceptance tests.' };
const LAYER = 'main';
export const STRIP = 'bed';
export const BUS = 'hall';
export const VERB = 'verb';
export const LOOP_SPAN = 3;
export const TRANSPORT = 5;

export function filmSound(toneSha: string): JsonObject {
  return {
    transport: { sample_rate: RATE, span: TRANSPORT * SEC },
    strips: { [STRIP]: { track: 1, src: { asset: toneSha }, start: 0, in: 0, out: SEC, loop: true, span: LOOP_SPAN * SEC, bus: BUS } },
    buses: { [BUS]: { processors: [VERB], out: 'master' } },
    processors: { [VERB]: { kind: 'reverb', ir: { decay: 1, size: 0.5, damping: 0.3 }, mix: 0.5 } },
  };
}

export function film2d(toneSha: string): JsonObject {
  const sound = filmSound(toneSha);
  return {
    format: 1, id: 'film', profile: 'film', title: 'A looping bed through a hall', description: 'A flat film whose one sound loops through a reverb bus.',
    size: [320, 180], requires: { modules: { media: '^1' } },
    layers: { [LAYER]: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    items: {
      cam: { id: 'cam', kind: 'camera@1', layer: LAYER, name: 'Camera cam', order: 'a0cam', params: { projection: 'orthographic', target: [160, 90, 0], view_width: 320 } },
      title: { id: 'title', kind: 'text@1', layer: LAYER, name: 'Title', order: 'a1', params: { text: 'Looping bed under a hall', font: 'body', size: 20, box: { w: 280, h: 28 } }, at: { pos: [20, 20, 0] } },
    },
    camera: 'cam',
    transport: { span: `${TRANSPORT}s`, frame_rate: [24, 1], sample_rate: RATE },
    assets: { [STRIP]: { sha256: toneSha, license: LICENSE } },
    strips: sound['strips']!, buses: sound['buses']!, processors: sound['processors']!,
  };
}

export const mixCall = (doc: JsonObject, to: number): JsonObject => ({ call: 'media_mix', doc, segments: [{ from: 0, to: to * SEC, write: true }] });

export interface Mix { pcm: Pcm; taps: string[]; processors: Record<string, { kind: string; tail: number }> }
export function mixOf(evidence: string, reply: JsonObject, to: number, what: string): Mix {
  const m = obj(reply['mix'], `${what}: mix`);
  expect(int(m['sample_rate'], `${what}: mix.sample_rate`), `${what}: the mix runs at 48 kHz`).toBe(RATE);
  const segs = arr(m['segments'], `${what}: mix.segments`);
  expect(segs.length, `${what}: one segment reply`).toBe(1);
  const g = obj(segs[0], `${what}: mix.segments[0]`);
  const first = int(g['first'], `${what}: first`);
  const frames = int(g['frames'], `${what}: frames`);
  expect([first, first + frames], `${what}: the segment covers [0, ${to} s) at 48 kHz`).toEqual([0, sampleAt(to * SEC)]);
  const wav = floatWav(getAsset(evidence, hex(g['wav'], `${what}: wav`), `${what}: the WAV`), `${what}: the WAV`);
  expect(wav.rate, `${what}: the WAV's rate`).toBe(RATE);
  expect([wav.channels.length, wav.channels[0]?.length], `${what}: the WAV holds the reply's channels and frames`).toEqual([int(g['channels'], `${what}: channels`), frames]);
  expect(interleavedSha(wav.channels), `${what}: the WAV's samples, interleaved f32le, hash to the reply's sha256`).toBe(hex(g['sha256'], `${what}: sha256`));
  const procs = obj(m['processors'], `${what}: mix.processors`);
  return {
    pcm: { first, frames, channels: wav.channels },
    taps: Object.keys(obj(g['taps'], `${what}: taps`)),
    processors: Object.fromEntries(Object.entries(procs).map(([id, p]) => {
      const o = obj(p, `${what}: mix.processors.${id}`);
      return [id, { kind: str(o['kind'], `${what}: mix.processors.${id}.kind`), tail: int(o['tail'], `${what}: mix.processors.${id}.tail`) }];
    })),
  };
}
