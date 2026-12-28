import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

export const AC1 = 'AC1 #5936.3b6f5c99';
export const AC2 = 'AC2 #5936.c1d859f3';

export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
const shown = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 1200) ?? 'undefined';

export function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function obj(value: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(value), `${what} is an object, got ${shown(value)}`).toBe(true);
  return value as JsonObject;
}
export function arr(value: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(value), `${what} is an array, got ${shown(value)}`).toBe(true);
  return value as JsonValue[];
}
export function str(value: JsonValue | undefined, what: string): string {
  expect(typeof value, `${what} is a string, got ${shown(value)}`).toBe('string');
  return value as string;
}
export function num(value: JsonValue | undefined, what: string): number {
  expect(typeof value, `${what} is a number, got ${shown(value)}`).toBe('number');
  return value as number;
}
export function none(problems: readonly string[], what: string): void {
  expect(problems, `${what}:\n  ${problems.join('\n  ')}`).toEqual([]);
}
export const repoJson = (path: string): JsonObject => obj(JSON.parse(readFileSync(join(REPO, path), 'utf8')) as JsonValue, path);

function referenceMacs(): string[] {
  const listed = JSON.parse(readFileSync(join(REPO, 'crates/deep-show/reference-macs.json'), 'utf8')) as string[];
  return [...new Set([...listed, 'Mac18,1'])];
}
function notReference(): string | null {
  if (process.platform !== 'darwin') return `the criteria read frames on a reference Mac (macOS's Metal device); this is ${process.platform}`;
  const model = spawnSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8' }).stdout?.trim() ?? '';
  const macs = referenceMacs();
  return macs.includes(model) ? null : `the criteria read frames on a reference Mac (${macs.join(', ')}); this machine is ${model || 'unknown'}`;
}
export function requireReference(skip: (note?: string) => never): void {
  const why = notReference();
  if (why) skip(`INCONCLUSIVE: ${why}; this is not a pass`);
}

export function unchangedFiles(pins: Record<string, string>): string[] {
  return Object.entries(pins).flatMap(([path, want]) => {
    const file = join(REPO, path);
    if (!existsSync(file)) return [`${path} is gone; the base holds it with SHA-256 ${want}`];
    const got = sha256(readFileSync(file));
    return got === want ? [] : [`${path} changed: its SHA-256 is ${got}, the base's ${want}`];
  });
}

interface InnerTest { file: string; name: string; status: string; message: string }
interface InnerRun { tests: InnerTest[]; fileErrors: string[]; missing: string[]; seconds: number }

export function runVitestFiles(files: readonly string[], hours: number): InnerRun {
  const dir = mkdtempSync(join(tmpdir(), 'deep-5936-suites-'));
  try {
    const report = join(dir, 'report.json');
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('VITEST') && k !== 'DEEP_PROOF_VITEST_REPORT')) as NodeJS.ProcessEnv;
    const started = Date.now();
    const run = spawnSync(process.execPath, [join(REPO, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--no-file-parallelism', '--reporter=json', `--outputFile.json=${report}`, ...files], {
      cwd: REPO, env, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: hours * 3_600_000, killSignal: 'SIGKILL',
    });
    const seconds = Math.round((Date.now() - started) / 1000);
    const timedOut = run.error !== undefined && (run.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
    expect(timedOut, `vitest on ${files.join(', ')} finished within ${hours} hours`).toBe(false);
    expect(existsSync(report), `vitest on ${files.join(', ')} wrote its JSON report (exit ${run.status}); its output ends:\n${(run.stdout ?? '').slice(-2000)}\n${(run.stderr ?? '').slice(-2000)}`).toBe(true);
    const json = JSON.parse(readFileSync(report, 'utf8')) as { testResults?: { name: string; status: string; message?: string; assertionResults?: { ancestorTitles: string[]; title: string; status: string; failureMessages?: string[] }[] }[] };
    const tests: InnerTest[] = []; const fileErrors: string[] = []; const seen = new Set<string>();
    for (const f of json.testResults ?? []) {
      const file = relative(realpathSync(REPO), realpathSync(f.name));
      seen.add(file);
      const results = f.assertionResults ?? [];
      if (f.status === 'failed' && !results.some((t) => t.status === 'failed')) fileErrors.push(`${file} failed outside its tests: ${(f.message ?? '').split('\n')[0]}`);
      for (const t of results) tests.push({ file, name: [...t.ancestorTitles, t.title].join(' › '), status: t.status, message: (t.failureMessages?.[0] ?? '').split('\n').filter(Boolean).slice(0, 4).join(' / ') });
    }
    return { tests, fileErrors, missing: files.filter((f) => !seen.has(f)), seconds };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

interface Verdicts { failed: string[]; inconclusive: string[]; passed: string[] }
export function verdictsOf(run: InnerRun, files: readonly string[]): Verdicts {
  const failed = [...run.missing.map((f) => `${f} did not run`), ...run.fileErrors];
  const inconclusive: string[] = []; const passed: string[] = [];
  for (const f of files) if (!run.missing.includes(f) && !run.tests.some((t) => t.file === f)) failed.push(`${f} reports no test`);
  for (const t of run.tests) {
    const at = `${t.file} › ${t.name.slice(0, 200)}`;
    if (t.status === 'passed') passed.push(at);
    else if (t.status === 'failed' && /^\S*Error: INCONCLUSIVE:/.test(t.message)) inconclusive.push(`${at}: ${t.message.slice(0, 500)}`);
    else if (t.status === 'failed') failed.push(`${at} fails: ${t.message.slice(0, 1200)}`);
    else inconclusive.push(`${at} did not run here (${t.status})`);
  }
  return { failed, inconclusive, passed };
}

const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);
const targetDir = (): string => process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target');
const CARGO_ARGS = ['build', '--locked', '--bin', 'deep-gpu'];
function cargoBuild(): string {
  const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
  const run = spawnSync('cargo', CARGO_ARGS, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${CARGO_ARGS.join(' ')} failed:\n${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(0, 4000)}`;
  return '';
}
export function useGpu(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    if (notReference()) return;
    dir = mkdtempSync(join(tmpdir(), 'deep-5936-bin-'));
    error = cargoBuild();
    if (error === '') copyFileSync(join(targetDir(), 'debug', exe('deep-gpu')), join(dir, exe('deep-gpu')));
  }, 3_600_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(error, `the binary builds: cargo ${CARGO_ARGS.join(' ')}`).toBe('');
    return join(dir, exe('deep-gpu'));
  };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-5936-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export function runGpu(bin: string, out: string, calls: JsonObject[]): JsonObject[] {
  const name = 'deep-gpu run';
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 900_000, killSignal: 'SIGKILL' });
  const timedOut = run.error !== undefined && (run.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  if (run.error && !timedOut) throw Error(`${name}: ${run.error.message}`);
  const stdout = run.stdout ?? '';
  expect(timedOut, `${name} finished within its timeout`).toBe(false);
  expect(run.status, `${name} exited 0 (${run.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = stdout.split('\n').filter((line) => line !== '');
  expect(lines.length, `${name}: one output line per input line`).toBe(1);
  let parsed: JsonValue;
  try { parsed = JSON.parse(lines[0]!) as JsonValue; } catch { return expect.fail(`${name}: its answer is JSON: ${lines[0]!.slice(0, 600)}`); }
  const answer = obj(parsed, `${name}: the answer`);
  expect(answer['ok'], `${name} refused the scenario: ${shown(answer)}`).toBe(true);
  const replies = arr(answer['replies'], `${name}: replies`).map((r, i) => obj(r, `${name}: replies[${i}]`));
  expect(replies.length, `${name}: one reply per call`).toBe(calls.length);
  return replies;
}
export function requireHardware(bin: string, out: string): void {
  const [reply] = runGpu(bin, out, [{ call: 'full_lane' }]);
  const adapter = reply!['adapter'];
  if (!isObject(adapter)) throw Error(`BLOCKED: the GPU layer names no adapter (${shown(reply)}); nothing is judged without a hardware GPU`);
  if (adapter['type'] === 'cpu') throw Error(`BLOCKED: the GPU layer runs on a software adapter (${shown(adapter)}); these frames are judged only on the reference Mac's GPU`);
}
function answered(reply: JsonObject, what: string): JsonObject {
  if (reply['code'] === 'unsupported_platform') throw Error(`BLOCKED: ${what} reports unsupported_platform`);
  expect(reply['code'], `${what} was answered, not refused: ${shown(reply)}`).toBeUndefined();
  return reply;
}
export function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

export interface Frame0 { final: string; linear: string; ids: string; picks: Map<number, string>; cascades: number; passes: string[] }
export function frame0Of(reply: JsonObject, what: string): Frame0 {
  answered(reply, what);
  const frames = arr(reply['frames'], `${what}: frames`).map((v, i) => obj(v, `${what}: frames[${i}]`));
  const f = frames.find((x) => x['frame'] === 0);
  expect(f, `${what}: frame 0 is in the reply`).toBeDefined();
  const pk = obj(f!['picks'], `${what}: frame 0's picks`);
  const picks = new Map(Object.entries(pk).map(([k, id]) => [Number(k), str(id, `${what}: picks[${k}]`)]));
  const c = f!['cascades'];
  const cascades = isObject(c) ? arr(c['maps'], `${what}: cascades.maps`).length : 0;
  const passes = arr(reply['passes'] ?? [], `${what}: passes`).map((p, i) => str(obj(p, `${what}: passes[${i}]`)['name'], `${what}: passes[${i}].name`));
  return { final: str(f!['final'], `${what}: final`), linear: str(f!['linear'], `${what}: linear`), ids: str(f!['ids'], `${what}: ids`), picks, cascades, passes };
}
function readNamed(out: string, hash: string, ext: string, what: string): Buffer {
  expect(hash, `${what} is written, named by a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  const file = readFileSync(join(out, `${hash}.${ext}`));
  expect(sha256(file), `${what}'s file hashes to its name`).toBe(hash);
  return file;
}
export function readLinear(out: string, hash: string, size: [number, number], what: string): Float32Array {
  const file = readNamed(out, hash, 'f32', what);
  expect(file.length, `${what} holds ${size[0]} × ${size[1]} f32 RGBA pixels`).toBe(size[0] * size[1] * 16);
  const rgb = new Float32Array(size[0] * size[1] * 3);
  for (let i = 0; i < size[0] * size[1]; i++) for (let k = 0; k < 3; k++) rgb[i * 3 + k] = file.readFloatLE(i * 16 + k * 4);
  return rgb;
}
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
function decodeRgbaPng(file: Buffer, what: string): { width: number; height: number; rgba: Uint8Array } {
  expect(file.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), `${what} is a PNG`).toBe(true);
  let at = 8; let width = 0; let height = 0; let depth = 0; let color = 0; let interlace = 0;
  const data: Buffer[] = [];
  while (at < file.length) {
    const l = file.readUInt32BE(at); const type = file.toString('latin1', at + 4, at + 8); const body = file.subarray(at + 8, at + 8 + l);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; interlace = body[12]!; }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + l;
  }
  expect([depth, color, interlace], `${what} is an 8-bit RGBA PNG with no interlace`).toEqual([8, 6, 0]);
  const stride = width * 4;
  const raw = inflateSync(Buffer.concat(data));
  const rgba = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= 4 ? line[i - 4]! : 0; const b = previous[i]!; const c = i >= 4 ? previous[i - 4]! : 0; const x = line[i]!;
      const v = filter === 0 ? x : filter === 1 ? x + a : filter === 2 ? x + b : filter === 3 ? x + ((a + b) >> 1) : x + paeth(a, b, c);
      line[i] = v & 255;
    }
    rgba.set(line, y * stride);
    previous = line;
  }
  return { width, height, rgba };
}
export function readIds(out: string, f: Frame0, size: [number, number], what: string): string[] {
  const png = decodeRgbaPng(readNamed(out, f.ids, 'png', what), what);
  expect([png.width, png.height], `${what} is ${size[0]} × ${size[1]}`).toEqual(size);
  const ids: string[] = new Array(size[0] * size[1]);
  for (let i = 0; i < ids.length; i++) {
    const o = i * 4;
    const pick = (png.rgba[o]! + png.rgba[o + 1]! * 256 + png.rgba[o + 2]! * 65_536 + png.rgba[o + 3]! * 16_777_216) >>> 0;
    ids[i] = pick === 0 ? '' : f.picks.get(pick) ?? `unknown:${pick}`;
  }
  return ids;
}
