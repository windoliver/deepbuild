import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const TEXT_SIZE = '#6195.aa1bd803';
export const OTHER_FIELDS = '#6195.e820fbad';
export const LISTED = '#6195.21a87c44';
export const DRAWN_KEEPS_LITERAL = 'drawn_keeps_frame_literal';
export const LENGTH_DRAWS_DEFAULT = 'frame_length_draws_default';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const TIMEOUT = 1_200_000;
const RUN_TIMEOUT = 600_000;
const MIB = 1024 * 1024;
export const FIGURE: [number, number] = [800, 400];
export const TOLERANCE = 8;
const SESSION = 'sess-6195';
const DOC = '01JB6195D00000000000000001';

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const swaps: [string, string][] = [[resolve(REPO), '<checkout>'], [`/private${tmpdir()}`, '<tmp>'], [tmpdir(), '<tmp>'], [homedir(), '~']];
function redact(text: string): string {
  let out = text;
  for (const [from, to] of swaps) if (from) out = out.split(from).join(to);
  return out;
}
export const brief = (v: unknown, n = 1200): string => redact((JSON.stringify(v) ?? 'undefined').slice(0, n));
export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
export const short = (sha: string): string => `${sha.slice(0, 8)}…`;

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 20).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], names: readonly string[], what: string): void {
  expect(failures.length, `${what} fails the judgement the work passes`).toBeGreaterThan(0);
  const text = failures.join('\n');
  for (const n of names) expect(text.includes(n), `${what}'s failure names ${n}: ${text.slice(0, 1500)}`).toBe(true);
}
export function blocked(reason: string): never {
  return expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}
export function inconclusive(reason: string): never {
  return expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}

const TARGET = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const BUILD = ['build', '--locked', '-p', 'deep-show', '--bin', 'deep-show'];
const made: string[] = [];
export function folder(): string {
  const d = mkdtempSync(join(tmpdir(), 'deep-6195-'));
  made.push(d);
  return d;
}
export function useShow(): () => string {
  let bin = '';
  let error = '';
  let missing = false;
  beforeAll(() => {
    const env = {
      ...process.env,
      CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
      CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
      ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
    };
    const r = spawnSync('cargo', BUILD, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 64 * MIB });
    if (r.error) { error = `cargo could not run: ${r.error.message}`; missing = true; return; }
    if (r.status !== 0) {
      error = redact(`cargo ${BUILD.join(' ')} failed:\n${(r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download|^warning/.test(l)).join('\n').slice(-4000)}`);
      return;
    }
    bin = join(folder(), 'deep-show');
    copyFileSync(join(TARGET(), 'debug', 'deep-show'), bin);
  }, 2 * TIMEOUT);
  afterAll(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => {
    if (missing) blocked(error);
    expect(error, `deep-show builds: cargo ${BUILD.join(' ')}`).toBe('');
    if (process.platform !== 'darwin') blocked(`an export and deep-show screen draw on macOS only, and this is ${process.platform}`);
    return bin;
  };
}

export function figure(title: string, items: Record<string, JsonObject>): JsonObject {
  return {
    format: 1, id: DOC, profile: 'figure', title, description: 'A figure of 800 by 400 whose lengths are written in fw and fh or as numbers.',
    size: [...FIGURE], items,
  };
}

function scenario(evidence: string, calls: JsonObject[], planted: string | undefined): JsonObject {
  return {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-6195', name: 'Test agent: fw and fh', process: { pid: 4100, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1_000 }],
    panels: { p1: { rect: [0, 0, FIGURE[0], FIGURE[1]] } },
    docs: { [DOC]: { panel: 'p1' } },
    ...(planted ? { planted } : {}),
    calls,
  };
}

const GPU_CODES = ['unsupported_platform', 'gpu_unavailable'];
function blockedWithoutGpu(v: JsonValue | undefined, what: string): void {
  const text = JSON.stringify(v) ?? '';
  const code = GPU_CODES.find((c) => text.includes(`"code":"${c}"`));
  if (code) blocked(`${what}: ${code}: no Metal device or window to draw on`);
}

function oneAnswer(bin: string, command: 'run' | 'screen', line: JsonObject, label: string): JsonObject {
  const r = spawnSync(bin, [command], { cwd: REPO, input: `${JSON.stringify(line)}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: RUN_TIMEOUT, killSignal: 'SIGKILL', env: { ...process.env, HOME: folder() } });
  if (r.error) expect.fail(`${label}: ${(r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT' ? `did not answer within ${RUN_TIMEOUT / 60_000} minutes` : `could not run: ${r.error.message}`}`);
  expect(r.status, `${label} exits 0; stdout: ${redact((r.stdout ?? '').slice(0, 1200))}; stderr: ${redact((r.stderr ?? '').slice(-2000))}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${label}: one answer line`).toBe(1);
  let answer: JsonValue;
  try { answer = JSON.parse(lines[0]!) as JsonValue; } catch { return expect.fail(`${label}: its line is JSON: ${redact(lines[0]!.slice(0, 1200))}`); }
  expect(isObject(answer), `${label}: the answer is an object: ${brief(answer)}`).toBe(true);
  const out = answer as JsonObject;
  blockedWithoutGpu(out, label);
  expect(out['ok'], `${label} takes the line (ok: true); it answered ${brief(out, 2000)}`).toBe(true);
  return out;
}

export interface Image { width: number; height: number; rgba: Uint8Array }
export function decodePng(png: Buffer, what: string): Image {
  expect(png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), `${what} is a PNG`).toBe(true);
  let width = 0, height = 0, depth = 0, color = 0;
  const data: Buffer[] = [];
  for (let k = 8; k + 8 <= png.length;) {
    const size = png.readUInt32BE(k);
    const type = png.toString('latin1', k + 4, k + 8);
    const body = png.subarray(k + 8, k + 8 + size);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; }
    if (type === 'IDAT') data.push(body);
    k += size + 12;
  }
  expect(depth === 8 && (color === 6 || color === 2), `${what} is 8-bit RGB or RGBA (depth ${depth}, color type ${color})`).toBe(true);
  const n = color === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(data));
  const stride = width * n;
  const out = new Uint8Array(width * height * 4);
  const prev = new Uint8Array(stride);
  const cur = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x]!;
      const a = x >= n ? cur[x - n]! : 0;
      const b = prev[x]!;
      const c = x >= n ? prev[x - n]! : 0;
      const p = a + b - c;
      const paeth = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c;
      cur[x] = (v + [0, a, b, (a + b) >> 1, paeth][filter]!) & 255;
    }
    for (let x = 0; x < width; x++) for (let k = 0; k < 4; k++) out[(y * width + x) * 4 + k] = k < n ? cur[x * n + k]! : 255;
    prev.set(cur);
  }
  return { width, height, rgba: out };
}

export function pixelsApart(a: Image, b: Image): number {
  if (a.width !== b.width || a.height !== b.height) return Math.max(a.width * a.height, b.width * b.height);
  let off = 0;
  for (let i = 0; i < a.width * a.height; i++) {
    const o = i * 4;
    if ([0, 1, 2, 3].some((k) => Math.abs(a.rgba[o + k]! - b.rgba[o + k]!) > TOLERANCE)) off++;
  }
  return off;
}

export type Surface = 'eval pixels' | 'render_back' | 'the exported PNG';
export const SURFACES: Surface[] = ['eval pixels', 'render_back', 'the exported PNG'];
export interface Drawn {
  shown: JsonObject;
  errors: JsonObject[];
  bytes: Record<Surface, string | null>;
  missing: Record<Surface, string>;
  window: Image | null;
  windowMissing: string;
}

const errorsOf = (reply: JsonObject): JsonObject[] => (Array.isArray(reply['issues']) ? reply['issues'].filter(isObject).filter((i) => i['severity'] === 'error') : []);
function snapshotOf(reply: JsonObject | undefined): string | null {
  const snaps = reply && Array.isArray(reply['snapshots']) ? reply['snapshots'].filter(isObject) : [];
  const sha = snaps[0]?.['sha256'];
  return typeof sha === 'string' && /^[0-9a-f]{64}$/.test(sha) ? sha : null;
}

const cache = new Map<string, Drawn>();
export function drawn(bin: string, document: JsonObject, what: string, planted?: string): Drawn {
  const key = `${planted ?? ''}\n${JSON.stringify(document)}`;
  const kept = cache.get(key);
  if (kept) return kept;
  const label = `${what}${planted ? ` (planted ${planted})` : ''}`;
  const dir = folder();
  const out = join(dir, 'frames');
  const calls: JsonObject[] = [
    { call: 'deep_show', session: SESSION, doc: DOC, document, include: ['issues'] },
    { call: 'eval', doc: DOC, t: 0, pixels: true },
    { call: 'render_back', session: SESSION, doc: DOC, rev: 1, t: 0, size: [...FIGURE] },
    { call: 'export', doc: DOC, out, range: { still: { t: 0 } }, video: { codec: 'png_seq' } },
  ];
  const run = oneAnswer(bin, 'run', scenario(join(dir, 'evidence'), calls, planted), `deep-show run of ${label}`);
  const replies = Array.isArray(run['replies']) ? run['replies'].filter(isObject) : [];
  expect(replies.length, `deep-show run of ${label}: one reply per call: ${brief(run)}`).toBe(calls.length);
  const [shown, evaluated, back, exported] = replies as [JsonObject, JsonObject, JsonObject, JsonObject];
  const frame = join(out, '000000.png');
  const bytes: Record<Surface, string | null> = {
    'eval pixels': snapshotOf(evaluated),
    render_back: back['outcome'] === 'presented' ? snapshotOf(back) : null,
    'the exported PNG': exported['outcome'] === 'exported' && existsSync(frame) ? sha256(readFileSync(frame)) : null,
  };
  const missing: Record<Surface, string> = { 'eval pixels': brief(evaluated, 600), render_back: brief(back, 600), 'the exported PNG': brief(exported, 600) };
  const errors = errorsOf(shown);
  let window: Image | null = null;
  let windowMissing = `not drawn: the show answered ${errors.length} error issue(s)`;
  if (errors.length === 0) {
    const png = join(folder(), 'window.png');
    const line = { ...scenario(join(dir, 'screen-evidence'), [calls[0]!], planted), window: [...FIGURE], out: png, t: 0, scale: 1 };
    const screen = oneAnswer(bin, 'screen', line, `deep-show screen of ${label}`);
    window = existsSync(png) ? decodePng(readFileSync(png), `the window of ${label}`) : null;
    windowMissing = brief(screen, 600);
  }
  const result: Drawn = { shown, errors, bytes, missing, window, windowMissing };
  cache.set(key, result);
  return result;
}

export function referenceOf(d: Drawn, what: string): void {
  expect(d.shown['outcome'], `${what} is presented: ${brief(d.shown, 1500)}`).toBe('presented');
  expect(d.errors.map((e) => brief(e, 400)), `${what} is presented with no error`).toEqual([]);
  for (const s of SURFACES) expect(d.bytes[s], `${what} draws in ${s}: ${d.missing[s]}`).not.toBeNull();
  expect(d.window, `${what} draws in the window (deep-show screen): ${d.windowMissing}`).not.toBeNull();
  expect([d.window!.width, d.window!.height], `${what}: the window PNG is ${FIGURE[0]} × ${FIGURE[1]} at scale 1`).toEqual([...FIGURE]);
}

export function sameDrawingFailures(got: Drawn, want: Drawn, says: string, also?: { other: Drawn; named: string }): string[] {
  const failures: string[] = [];
  if (got.shown['outcome'] !== 'presented' || got.errors.length > 0) {
    failures.push(`${says}: the show is not presented clean (outcome ${brief(got.shown['outcome'] ?? null)}, errors ${brief(got.errors, 600)})`);
    return failures;
  }
  for (const s of SURFACES) {
    const g = got.bytes[s];
    const w = want.bytes[s]!;
    if (g === null) { failures.push(`${says}: ${s} draws nothing: ${got.missing[s]}`); continue; }
    if (g === w) continue;
    const like = also && also.other.bytes[s] === g ? `, the bytes ${also.named} draws` : '';
    failures.push(`${says}: ${s} draws other bytes (${short(g)}) than the number does (${short(w)})${like}`);
  }
  if (got.window === null) failures.push(`${says}: the window draws nothing: ${got.windowMissing}`);
  else {
    const off = pixelsApart(got.window, want.window!);
    if (off > 0) {
      const like = also && also.other.window && pixelsApart(got.window, also.other.window) === 0 ? `, the picture ${also.named} draws` : '';
      failures.push(`${says}: the window (deep-show screen) draws ${off} px more than ${TOLERANCE} code values from the number's window${like}`);
    }
  }
  return failures;
}
