import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';
import { FILMIC, PLAIN, decodePng, encodeApng, encodePng, lumaAt, type Image } from '../1383/helpers.ts';
import type { Size } from './fixtures.ts';
import { brief, isObject, type JsonObject, type JsonValue, type Pixel } from './judges.ts';
import { FPS, flicksAtStep, type V3 } from './models.ts';
import type { Source } from './programs.ts';

export { FILMIC, PLAIN, encodeApng, encodePng, type Image };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const AC = {
  1: '#214.b5d3cadc', 2: '#214.b7fd94d3', 3: '#214.3fdb8199', 4: '#214.751b2f23', 5: '#214.cee89821',
  6: '#214.ec44aa0d', 7: '#214.571429f4', 8: '#214.6c64caae', 9: '#214.1078bb7e',
} as const;
export const DRAWN = 1_800_000;
export const CHECKED = 900_000;
const BUILD = 7_200_000;
const MIB = 1024 * 1024;

export function inconclusive(reason: string): never {
  return expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function blocked(reason: string): never {
  throw Error(`BLOCKED: ${reason}; this is not a pass`);
}
export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`the renderer draws on macOS's Metal device; this is ${process.platform}`);
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 24).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], named: readonly RegExp[], what: string): void {
  expect(failures.length, `${what}: this suite's judge fails the planted program`).toBeGreaterThan(0);
  expect(failures.some((f) => named.every((n) => n.test(f))), `${what}: a failure names ${named.map(String).join(' and ')}; the failures:\n  ${failures.slice(0, 12).join('\n  ')}`).toBe(true);
}
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
export const load = (): number => loadavg()[0] ?? Number.NaN;

const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));
const executable = (path: string): boolean => { try { accessSync(path, constants.X_OK); return true; } catch { return false; } };
function cargo(args: string[], cwd: string, env: NodeJS.ProcessEnv = {}): string {
  const run = spawnSync('cargo', args, {
    cwd, encoding: 'utf8', maxBuffer: 64 * MIB,
    env: {
      ...process.env, PATH: `/opt/homebrew/opt/rustup/bin${delimiter}${process.env['PATH'] ?? ''}`,
      CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0', ...env,
    },
  });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status === 0) return '';
  const lines = (run.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Locking|Updating/.test(l));
  return `cargo ${args.join(' ')} failed:\n${lines.join('\n').slice(-4000)}`;
}

export type Bin = 'deep-gpu' | 'deep-show';
interface Built { path: string; error: string }
function built(name: Bin, profile: 'debug' | 'release', into: string): Built {
  const supplied = process.env['DEEP_BIN_DIR'];
  if (supplied !== undefined && profile === 'debug') {
    const path = join(resolve(supplied), name);
    return { path, error: executable(path) ? '' : `DEEP_BIN_DIR holds no ${name} to run` };
  }
  const error = cargo(['build', '--locked', ...(profile === 'release' ? ['--release'] : []), '--bin', name], REPO);
  if (error) return { path: '', error };
  const path = join(into, `${name}-${profile}`);
  copyFileSync(join(targetDir(), profile, name), path);
  return { path, error: '' };
}
export function useBins(names: readonly Bin[]): (name: Bin, profile?: 'debug' | 'release') => string {
  let dir = '';
  const made = new Map<string, Built>();
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-214-bin-'));
    for (const name of names) made.set(`${name} debug`, built(name, 'debug', dir));
  }, BUILD);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return (name, profile = 'debug') => {
    const key = `${name} ${profile}`;
    if (!made.has(key)) made.set(key, built(name, profile, dir));
    const got = made.get(key)!;
    if (got.error) blocked(`${name} (${profile}) isn't built here: ${got.error}`);
    return got.path;
  };
}

export interface Program { name: string; bytes: Buffer; sha: string }
const WAT = join(REPO, 'tests', 'acceptance', '544', 'wat');
const assembledByText = new Map<string, Program>();
let assembler = '';
export function assembled(source: Source): Program {
  const known = assembledByText.get(source.text);
  if (known) return known;
  if (!assembler) {
    const target = join(targetDir(), 'acceptance-214-wat');
    const error = cargo(['build', '--locked', '--manifest-path', join(WAT, 'Cargo.toml')], WAT, { CARGO_TARGET_DIR: target });
    if (error) blocked(`#544's assembler (tests/acceptance/544/wat) didn't build: ${error}`);
    assembler = join(target, 'debug', 'acceptance-544-wat');
  }
  const dir = mkdtempSync(join(tmpdir(), 'deep-214-wat-'));
  try {
    writeFileSync(join(dir, `${source.name}.wat`), source.text);
    const run = spawnSync(assembler, [dir, join(dir, `${source.name}.wat`)], { encoding: 'utf8', maxBuffer: 64 * MIB });
    expect(run.status, `this suite's program ${source.name} assembles: ${(run.stderr ?? '').slice(-2000)}`).toBe(0);
    const bytes = readFileSync(join(dir, `${source.name}.wasm`));
    const program = { name: source.name, bytes, sha: sha256(bytes) };
    assembledByText.set(source.text, program);
    return program;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function useOut(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-214-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}
export function writeJson(dir: string, name: string, value: JsonObject): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}
export function assetOf(dir: string, program: Program): Record<string, string> {
  const path = join(dir, `${program.sha}.wasm`);
  writeFileSync(path, program.bytes);
  return { [program.sha]: path };
}
export function storedIn(evidence: string, program: Program): string {
  mkdirSync(join(evidence, program.sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, program.sha.slice(0, 2), program.sha.slice(2)), program.bytes);
  return program.sha;
}

function answered(bin: string, args: string[], line: JsonObject, label: string, within: number): JsonObject {
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify(line)}\n`, encoding: 'utf8', maxBuffer: 2048 * MIB, timeout: within, killSignal: 'SIGKILL' });
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${label} did not finish within ${within / 1000} s`);
  if (r.error && (r.error as NodeJS.ErrnoException).code !== 'EPIPE') throw Error(`${label}: ${r.error.message}`);
  expect(r.status, `${label} exits 0 (${r.signal ?? 'no signal'}); stdout: ${(r.stdout ?? '').slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-2500)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${label}: one answer line`).toBe(1);
  let answer: JsonValue;
  try { answer = JSON.parse(lines[0]!) as JsonValue; } catch { return expect.fail(`${label}: its line is JSON: ${lines[0]!.slice(0, 1500)}`); }
  expect(isObject(answer) && answer['ok'] === true, `${label} accepts the scenario: ${brief(answer, 2500)}`).toBe(true);
  return answer as JsonObject;
}
function repliesOf(answer: JsonObject, calls: number, label: string): JsonObject[] {
  const replies = Array.isArray(answer['replies']) ? answer['replies'].filter(isObject) : [];
  expect(replies.length, `${label}: one reply per call`).toBe(calls);
  return replies;
}

export type GpuPlant = 'mesh_rebuilds_every_chunk' | 'mesh_clamps_index' | 'skin_reads_next_step' | 'mesh_keeps_first_bounds';
export type ShowPlant = 'mesh_registers_collider';
export function runGpu(bin: string, out: string, calls: JsonObject[], what: string, planted?: GpuPlant): JsonObject[] {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const label = `${what}: deep-gpu ${args.join(' ')}`;
  return repliesOf(answered(bin, args, { out, calls }, label, DRAWN - 60_000), calls.length, label);
}

export interface View3d {
  doc: string; size: Size; assets: Record<string, string>; look?: JsonObject; fps?: number; from?: number; frames?: number;
  seeks?: { after: number; to: number }[]; capture?: number[]; counts?: boolean; timings?: boolean; clicks?: { frame: number; at: Pixel }[];
  project?: V3[]; world?: string[];
}
export function view3d(v: View3d): JsonObject {
  return {
    call: 'view3d', doc: v.doc, look: v.look ?? PLAIN, size: [...v.size], fps: v.fps ?? FPS, from: v.from ?? 0, frames: v.frames ?? 1, assets: { ...v.assets },
    ...(v.seeks ? { seeks: v.seeks.map((s) => ({ ...s })) } : {}),
    ...(v.capture ? { capture: [...v.capture], targets: ['final'] } : {}),
    ...(v.counts ? { counts: true } : {}),
    ...(v.timings ? { timings: true } : {}),
    ...(v.clicks ? { clicks: v.clicks.map((c) => ({ frame: c.frame, at: [...c.at] })) } : {}),
    ...(v.project ? { project: v.project.map((p) => [...p]) } : {}),
    ...(v.world ? { world: [...v.world] } : {}),
  };
}
export function framesOf(reply: JsonObject, what: string): JsonObject[] {
  if (reply['code'] === 'unsupported_platform' || reply['code'] === 'gpu_unavailable') inconclusive(`${what}: view3d answered ${String(reply['code'])}`);
  expect(reply['code'], `${what}: view3d draws the document and its mesh from logic, not refuses it: ${brief(reply, 1500)}`).toBeUndefined();
  return Array.isArray(reply['frames']) ? reply['frames'].filter(isObject) : expect.fail(`${what}: view3d reports its frames: ${brief(reply, 600)}`);
}
export function frameAt(frames: readonly JsonObject[], n: number, what: string): JsonObject {
  const f = frames.find((x) => x['frame'] === n);
  expect(f, `${what}: frame ${n} is drawn (frames ${frames.map((x) => String(x['frame'])).slice(0, 30).join(', ')})`).toBeDefined();
  return f!;
}
export function finalOf(out: string, frame: JsonObject, what: string): Image {
  const hash = frame['final'];
  const label = `${what}: frame ${String(frame['frame'])}'s final target`;
  expect(hash, `${label} is written, named by a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  const file = readFileSync(join(out, `${String(hash)}.png`));
  expect(sha256(file), `${label}'s file hashes to its name`).toBe(hash);
  return decodePng(file);
}
export const lumaOf = (image: Image, at: Pixel): number => lumaAt(image, Math.floor(at[0]), Math.floor(at[1]));

export const SESSION = 'sess-214';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-214', name: 'Test agent: meshes and skins from logic', process: { pid: 4100, start: 1_000 } } };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1_000 }];
const ulid = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
export const docId = (n: number): string => ulid('01JB214D', n);
export const claimId = (n: number): string => `claim:${ulid('01JB214C', n)}`;
export const reqId = (n: number): string => `req:${ulid('01JB214Q', n)}`;
export interface Scene { evidence: string; docs: readonly string[]; calls: JsonObject[]; claims?: JsonObject; planted?: ShowPlant }
export function runShow(bin: string, scene: Scene, what: string): JsonObject[] {
  const panels: JsonObject = {};
  const docs: JsonObject = {};
  scene.docs.forEach((d, i) => { panels[`p${i + 1}`] = { rect: [0, 0, 800, 600] }; docs[d] = { panel: `p${i + 1}` }; });
  const line: JsonObject = {
    evidence: scene.evidence, sessions: SESSIONS, processes: PROCESSES, panels, docs,
    ...(scene.claims ? { claims: scene.claims } : {}), ...(scene.planted ? { planted: scene.planted } : {}), calls: scene.calls,
  };
  const label = `${what}: deep-show run${scene.planted ? ` (planted ${scene.planted})` : ''}`;
  return repliesOf(answered(bin, ['run'], line, label, CHECKED - 60_000), scene.calls.length, label);
}
export const showCall = (doc: string, document: JsonObject): JsonObject => ({ call: 'deep_show', session: SESSION, doc, document, include: ['issues'] });
export const evalCall = (doc: string, step: number, more: JsonObject = {}): JsonObject => ({ call: 'eval', doc, t: flicksAtStep(step), pixels: false, ...more });
export const verdictCall = (claim: string): JsonObject => ({ call: 'verdict', claim });
export const claimOn = (doc: string, requirement: string, check: JsonObject): JsonObject =>
  ({ session: SESSION, deliverables: [doc], requirements: [{ id: requirement, check }] });

export interface Benchmark {
  fingerprint: () => JsonObject;
  judgeLimit: (o: { limit: number; runs: number[]; fingerprint: JsonObject; loads: { start: number; end: number }[] }) => { status: string; reason?: string };
  references: { name: string; model: string; chip: string; memoryBytes: number }[];
}
export const benchmark = async (): Promise<Benchmark> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
