import { spawnSync } from 'node:child_process';
import { accessSync, constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';
import { decodePng, encodeApng, encodeRgbaPng, type Image } from '../467/helpers.ts';
import {
  INSTANCER, LOOK, STREET_SIZE, allFrames, crowdItems, sessionDoc, sha256, street, type JsonObject, type JsonValue, type Size,
} from './fixtures.ts';
import { isObject, movingProblems } from './judge.ts';
import { PACK, herdText, modelProblems, type Herd } from './programs.ts';

export { decodePng, encodeApng, type Image };
export { isObject };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const AC = { 1: '#307.e8c0d746', 2: '#307.3fbf67ca', 3: '#307.8092462c' } as const;
export const TIMEOUT = 3_600_000;
const MIB = 1024 * 1024;

export const brief = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${brief(v, 600)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${brief(v, 600)}`).toBe(true);
  return v as JsonValue[];
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 30).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], named: string, what: string): void {
  expect(failures.length, `${what}: the criterion's judge fails the planted program`).toBeGreaterThan(0);
  expect(failures.some((f) => f.includes(named)), `${what}: a failure names ${named}; the failures:\n  ${failures.slice(0, 12).join('\n  ')}`).toBe(true);
}

export function blocked(why: string): never {
  throw Error(`BLOCKED: ${why}; this is not a pass`);
}
export function inconclusive(why: string): never {
  expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);
}
export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`the renderer draws on macOS's Metal device; this is ${process.platform}`);
}
export const load = (): number => loadavg()[0]!;

export type Bin = 'deep-gpu' | 'deep-show';
const RUSTUP = '/opt/homebrew/opt/rustup/bin';
const cargoEnv = (extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv => ({
  ...process.env, PATH: `${RUSTUP}${delimiter}${process.env['PATH'] ?? ''}`,
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0', ...extra,
});
const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));
function cargo(args: string[], cwd: string, extra: NodeJS.ProcessEnv = {}): string {
  const r = spawnSync('cargo', args, { cwd, env: cargoEnv(extra), encoding: 'utf8', maxBuffer: 64 * MIB });
  if (r.error) return `cargo could not run: ${r.error.message}`;
  if (r.status === 0) return '';
  const lines = (r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Locking|Updating/.test(l));
  return `cargo ${args.join(' ')} failed:\n${lines.join('\n').slice(-3000)}`;
}
const executable = (path: string): boolean => { try { accessSync(path, constants.X_OK); return true; } catch { return false; } };
export function useBins(names: Bin[]): (name: Bin) => string {
  let dir = '';
  const made = new Map<Bin, { path: string; error: string }>();
  beforeAll(() => {
    const supplied = process.env['DEEP_BIN_DIR'];
    dir = mkdtempSync(join(tmpdir(), 'deep-307-bin-'));
    for (const name of names) {
      if (supplied !== undefined) {
        const path = join(resolve(supplied), name);
        made.set(name, { path, error: executable(path) ? '' : `DEEP_BIN_DIR holds no ${name} to run` });
        continue;
      }
      const error = cargo(['build', '--locked', '--bin', name], REPO);
      const path = join(dir, name);
      if (error === '') copyFileSync(join(targetDir(), 'debug', name), path);
      made.set(name, { path, error });
    }
  }, 2 * TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return (name) => {
    const got = made.get(name);
    if (!got) blocked(`${name} was not built before the tests`);
    if (got.error) blocked(`${name} can't be run: ${got.error}`);
    return got.path;
  };
}

export interface Program { name: string; bytes: Buffer; sha: string }
const WAT_DIR = join(REPO, 'tests', 'acceptance', '544', 'wat');
let assembler = '';
const assembled = new Map<string, Program>();
export function programOf(h: Herd): Program {
  const known = assembled.get(h.name);
  if (known) return known;
  const wrong = modelProblems(h);
  if (wrong.length) blocked(`the suite's own program ${h.name} is wrong: ${wrong.join('; ')}`);
  if (!assembler) {
    const target = join(targetDir(), 'acceptance-307-wat');
    const error = cargo(['build', '--locked', '--manifest-path', join(WAT_DIR, 'Cargo.toml')], WAT_DIR, { CARGO_TARGET_DIR: target });
    if (error) blocked(`#544's assembler (tests/acceptance/544/wat) didn't build: ${error}`);
    assembler = join(target, 'debug', 'acceptance-544-wat');
  }
  const dir = mkdtempSync(join(tmpdir(), 'deep-307-wat-'));
  try {
    const file = join(dir, `${h.name}.wat`);
    writeFileSync(file, herdText(h));
    const r = spawnSync(assembler, [dir, file], { encoding: 'utf8', maxBuffer: 64 * MIB });
    if (r.status !== 0) blocked(`#544's assembler refused the suite's own program ${h.name}: ${(r.stderr ?? '').slice(-2000)}`);
    const bytes = readFileSync(join(dir, `${h.name}.wasm`));
    const program = { name: h.name, bytes, sha: sha256(bytes) };
    assembled.set(h.name, program);
    return program;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function useOut(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-307-')); made.push(d); return d; };
}
export function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}
export function putAssets(dir: string, program: Program | null): Record<string, string> {
  const out: Record<string, string> = {};
  const put = (bytes: Buffer, sha: string, ext: string): void => {
    const path = join(dir, `${sha}.${ext}`);
    if (!existsSync(path)) writeFileSync(path, bytes);
    out[sha] = path;
  };
  for (const a of allFrames()) put(a.bytes, a.sha, 'gltf');
  if (program) put(program.bytes, program.sha, 'wasm');
  return out;
}
export function putEvidence(store: string, program: Program): void {
  for (const { bytes, sha } of [...allFrames(), program]) {
    mkdirSync(join(store, sha.slice(0, 2)), { recursive: true });
    writeFileSync(join(store, sha.slice(0, 2), sha.slice(2)), bytes);
  }
}

export type Planted = 'cycle_advances_by_frames_drawn';
export function runGpu(bin: string, out: string, calls: JsonObject[], what: string, planted?: Planted): JsonObject[] {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const label = `${what}: deep-gpu ${args.join(' ')}`;
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 2048 * MIB, timeout: 3_000_000, killSignal: 'SIGKILL' });
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${label} did not finish within 3,000 s`);
  if (r.error && (r.error as NodeJS.ErrnoException).code !== 'EPIPE') blocked(`${label} could not run: ${r.error.message}`);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  let answer: JsonValue = null;
  try { answer = JSON.parse(lines[0] ?? 'null') as JsonValue; } catch { answer = null; }
  if (planted && isObject(answer) && answer['ok'] === false) expect.fail(`${label}: this build holds no planted program ${planted}: it answers ${brief(answer, 400)}`);
  expect(r.status, `${label} exits 0 (${r.signal ?? 'no signal'}); stdout: ${(r.stdout ?? '').slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  expect(lines.length, `${label}: one output line`).toBe(1);
  const a = obj(answer, `${label}: the answer`);
  expect(a['ok'], `${label} takes the scenario: ${brief(a, 3000)}`).toBe(true);
  const replies = arr(a['replies'], `${label}: replies`).map((x, i) => obj(x, `${label}: replies[${i}]`));
  expect(replies.length, `${label}: one reply per call`).toBe(calls.length);
  return replies;
}

export interface View {
  doc: string; size: Size; fps: number; from?: number; frames?: number; seeks?: { after: number; to: number }[];
  capture?: number[]; targets?: ('final' | 'ids')[]; counts?: boolean; timings?: boolean; evaluate?: string[]; assets?: Record<string, string>;
}
export const view3d = (v: View): JsonObject => ({ call: 'view3d', look: LOOK, from: 0, frames: 1, ...(v as unknown as JsonObject) });
export function framesOf(reply: JsonObject, what: string): JsonObject[] {
  if (reply['code'] === 'unsupported_platform' || reply['code'] === 'gpu_unavailable') inconclusive(`${what}: view3d answers ${String(reply['code'])}`);
  expect(reply['code'], `${what}: view3d draws the document, not refuses it: ${brief(reply, 2500)}`).toBeUndefined();
  return arr(reply['frames'], `${what}: frames`).map((f, i) => obj(f, `${what}: frames[${i}]`));
}
export function frameOf(frames: JsonObject[], n: number, what: string, nth = 0): JsonObject {
  const found = frames.filter((x) => x['frame'] === n)[nth];
  expect(found, `${what}: frame ${n} is drawn (frames ${frames.map((x) => String(x['frame'])).slice(0, 40).join(', ')})`).toBeDefined();
  return found!;
}
export const hashOf = (frame: JsonObject): string | null => (typeof frame['pixel_hash'] === 'string' && frame['pixel_hash'] !== '' ? frame['pixel_hash'] : null);
export function fileOf(out: string, frame: JsonObject, target: 'final' | 'ids', what: string): Image {
  const hash = frame[target];
  const label = `${what}: frame ${String(frame['frame'])}'s ${target} target`;
  expect(hash, `${label} is written, named by a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  const file = readFileSync(join(out, `${String(hash)}.png`));
  expect(sha256(file), `${label}'s file hashes to its name`).toBe(hash);
  return decodePng(file);
}
export function pickAt(out: string, frame: JsonObject, at: [number, number], what: string): string | null {
  const png = fileOf(out, frame, 'ids', what);
  const picks = obj(frame['picks'], `${what}: frame ${String(frame['frame'])} names the element each pick ID stands for (picks)`);
  const o = (at[1] * png.width + at[0]) * 4;
  const pick = (png.rgba[o]! + png.rgba[o + 1]! * 256 + png.rgba[o + 2]! * 65_536 + png.rgba[o + 3]! * 16_777_216) >>> 0;
  if (pick === 0) return null;
  return typeof picks[String(pick)] === 'string' ? (picks[String(pick)] as string) : `unknown pick ${pick}`;
}
export const pngBytes = (im: Image): Buffer => encodeRgbaPng(im.width, im.height, (x, y) => {
  const o = (y * im.width + x) * 4;
  return [im.rgba[o]!, im.rgba[o + 1]!, im.rgba[o + 2]!, im.rgba[o + 3]!];
});

const PLAYS_FROM = 5;
let cycles: { error: unknown } | null = null;
export function requireCycles(bin: string, out: string): void {
  if (cycles === null) {
    try { playsCycles(bin, out); cycles = { error: null }; } catch (error) { cycles = { error }; }
  }
  if (cycles.error !== null) throw cycles.error;
}
function playsCycles(bin: string, out: string): void {
  requireMetal();
  const program = programOf(PACK);
  const doc = writeJson(out, 'pack', sessionDoc('pack', STREET_SIZE, crowdItems(PACK, program.sha, { camera: street(-1) })));
  const [reply] = runGpu(bin, out, [view3d({ doc, size: STREET_SIZE, fps: 4, from: PLAYS_FROM, frames: 3, assets: putAssets(out, program) })], 'whether this build plays cycles');
  const hashes = framesOf(reply!, `a ${PACK.slots}-slot ${INSTANCER} over mesh sequences with cycle columns`).map(hashOf);
  none(movingProblems(`this build plays no cycle: ${PACK.slots} elements of walk, run and idle, past their sequences' 1 s`, hashes), 'an instancer plays its mesh sequences per element by its cycle');
}

export const SESSION = 'sess-307';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-307', name: 'An agent: loops on instancers', process: { pid: 4100, start: 1_000 } } };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1_000 }];
export const DOC = (n: number): string => `01JB307D${String(n).padStart(18, '0')}`;
export function runShow(bin: string, evidence: string, docs: string[], calls: JsonObject[], what: string): JsonObject[] {
  const panels: JsonObject = {};
  const docMap: JsonObject = {};
  docs.forEach((d, i) => { panels[`p${i + 1}`] = { rect: [0, 0, 800, 600] }; docMap[d] = { panel: `p${i + 1}` }; });
  const scenario = { evidence, sessions: SESSIONS, processes: PROCESSES, panels, docs: docMap, calls };
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 2048 * MIB, timeout: 3_000_000, killSignal: 'SIGKILL' });
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${what}: deep-show run did not finish within 3,000 s`);
  if (r.error && (r.error as NodeJS.ErrnoException).code !== 'EPIPE') blocked(`${what}: deep-show run could not run: ${r.error.message}`);
  expect(r.status, `${what}: deep-show run exits 0 (${r.signal ?? 'no signal'}); stdout: ${(r.stdout ?? '').slice(0, 800)}; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one answer line`).toBe(1);
  let parsed: JsonValue = null;
  try { parsed = JSON.parse(lines[0]!) as JsonValue; } catch { parsed = lines[0]!.slice(0, 800); }
  const answer = obj(parsed, `${what}: the answer`);
  expect(answer['ok'], `${what}: deep-show run takes the scenario: ${brief(answer)}`).toBe(true);
  const replies = arr(answer['replies'], `${what}: replies`).map((x, i) => obj(x, `${what}: replies[${i}]`));
  expect(replies.length, `${what}: one reply per call`).toBe(calls.length);
  return replies;
}
export const showCall = (doc: string, document: JsonObject): JsonObject => ({ call: 'deep_show', session: SESSION, doc, document, include: ['issues'] });
export const evalCall = (doc: string, t: number): JsonObject => ({ call: 'eval', doc, t, pixels: false });
export const logicCall = (doc: string, item: string, steps: number[]): JsonObject => ({ call: 'deep_query', session: SESSION, doc, what: 'logic', items: [item], steps, at: 0 });
export const kindsCall = (path: string): JsonObject => ({ call: 'deep_kinds', op: 'field', path });
export function presented(reply: JsonObject, what: string): void {
  expect(reply['outcome'], `${what} is presented at check: ${brief(reply['issues'] ?? reply, 2500)}`).toBe('presented');
  const errors = arr(reply['issues'] ?? [], `${what}: issues`).filter(isObject).filter((i) => i['severity'] === 'error');
  expect(errors, `${what} is presented with no error`).toEqual([]);
}

export async function judgeLimit(limit: number, runs: number[], loads: { start: number; end: number }[]): Promise<JsonObject> {
  const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as { fingerprint: () => JsonObject; judgeLimit: (o: unknown) => JsonObject };
  return bench.judgeLimit({ limit, runs, fingerprint: bench.fingerprint(), loads });
}
export function budgetsAgainstMergeBase(): { current: JsonValue; problem: string } {
  const current = JSON.parse(readFileSync(join(REPO, 'benchmarks', 'budgets.json'), 'utf8')) as JsonValue;
  const base = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' });
  if (base.status !== 0) return { current, problem: `git merge-base HEAD origin/main: ${(base.stderr ?? '').trim()}` };
  const held = spawnSync('git', ['show', `${base.stdout.trim()}:benchmarks/budgets.json`], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB });
  if (held.status !== 0) return { current, problem: `the merge base's benchmarks/budgets.json: ${(held.stderr ?? '').trim()}` };
  const script = `import { validateBudgets } from ${JSON.stringify(join(REPO, 'scripts', 'benchmark.mjs'))};\nconst [current, base] = JSON.parse(await new Response(process.stdin).text());\ntry { validateBudgets(current, base); process.stdout.write('valid'); } catch (e) { process.stdout.write(String(e.message)); }`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', script], { cwd: REPO, input: JSON.stringify([current, JSON.parse(held.stdout)]), encoding: 'utf8', maxBuffer: 64 * MIB, timeout: 120_000 });
  if (r.status !== 0) return { current, problem: `scripts/benchmark.mjs's validator could not run: ${(r.stderr ?? '').slice(-1500)}` };
  return { current, problem: r.stdout === 'valid' ? '' : `the perf lane's validator refuses budgets.json against the merge base's: ${r.stdout}` };
}
export function hwModel(): string {
  const r = spawnSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : 'an unknown machine';
}
