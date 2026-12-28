import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, beforeEach, expect, vi } from 'vitest';

vi.setConfig({ testTimeout: 7_200_000, hookTimeout: 7_200_000 });

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type Rgb = [number, number, number];
export type Box = [number, number, number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');

export const AC = {
  1: '#3890.a7b7ce32',
  2: '#3890.104892ac',
  3: '#3890.5fec1e82',
  4: '#3890.d7c9b903',
} as const;

export type Planted = 'prints_hidden_coverage' | 'knockout_pass_per_mark';

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const shown = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 1500) ?? 'undefined';
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${shown(v)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${shown(v)}`).toBe(true);
  return v as JsonValue[];
}
export function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string, got ${shown(v)}`).toBe('string');
  return v as string;
}
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
export const SHA = /^[0-9a-f]{64}$/;
export const readJson = (path: string): JsonValue => JSON.parse(readFileSync(path, 'utf8')) as JsonValue;

export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function blocked(reason: string): never {
  expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}: ${failures.slice(0, 8).join('; ')}`).toEqual([]);
}
export function requireGpu(): void {
  if (process.platform !== 'darwin') inconclusive(`the GPU layer draws on macOS's Metal device; this is ${process.platform}`);
}

export function cargoEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const pinned = join(homedir(), '.rustup', 'toolchains', '1.99.1-aarch64-apple-darwin', 'bin');
  const path = existsSync(pinned) ? `${process.env['PATH'] ?? ''}${delimiter}${pinned}` : process.env['PATH'];
  return { ...process.env, PATH: path, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', ...extra };
}
export function cargoBuild(cwd: string, args: string[], env: NodeJS.ProcessEnv = {}): string {
  const r = spawnSync('cargo', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: cargoEnv(env) });
  if (r.error) return `cargo could not run: ${r.error.message}`;
  if (r.status !== 0) return `cargo ${args.join(' ')} failed:\n${r.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(0, 4000)}`;
  return '';
}
export const targetDir = (): string => {
  const t = process.env['CARGO_TARGET_DIR'];
  return t ? resolve(REPO, t) : join(REPO, 'target');
};

export function useDeepGpu(): () => string {
  let dir = '';
  let error = 'the build did not run';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-3890-bin-'));
    error = cargoBuild(REPO, ['build', '--locked', '--bin', 'deep-gpu']);
    if (error === '') copyFileSync(join(targetDir(), 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  }, 7_200_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(error, 'deep-gpu builds: cargo build --locked --bin deep-gpu').toBe('');
    return join(dir, 'deep-gpu');
  };
}
export function useOut(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-3890-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export function runGpu(bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const label = `deep-gpu ${args.join(' ')}`;
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 * 1024, timeout: 3_000_000, killSignal: 'SIGKILL' });
  if (r.error) throw Error(`${label}: ${r.error.message}`);
  expect(r.status, `${label} exits 0 (${r.signal ?? 'no signal'}); stdout: ${(r.stdout ?? '').slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${label}: one answer line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${label}: the answer`);
  expect(answer['ok'], `${label} accepted the scenario: ${shown(answer)}`).toBe(true);
  const replies = arr(answer['replies'], `${label}: replies`).map((x, i) => obj(x, `${label}: replies[${i}]`));
  expect(replies.length, `${label}: one reply per call`).toBe(calls.length);
  return replies;
}

export interface Frame { frame: number; pixel_hash: string; final: string; gpu_ms: JsonValue | undefined }
export function framesOf(reply: JsonObject, what: string): Frame[] {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  expect(reply['code'], `${what} was answered, not refused: ${shown(reply)}`).toBeUndefined();
  return arr(reply['frames'], `${what}: frames`).map((v, i) => {
    const f = obj(v, `${what}: frames[${i}]`);
    return { frame: Number(f['frame']), pixel_hash: String(f['pixel_hash']), final: String(f['final']), gpu_ms: f['gpu_ms'] };
  });
}
export function frameAt(reply: JsonObject, n: number, what: string): Frame {
  const f = framesOf(reply, what).find((x) => x.frame === n);
  expect(f, `${what}: frame ${n} is in the reply`).toBeDefined();
  return f!;
}

export interface Image { width: number; height: number; rgba: Uint8Array }
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
export function decodePng(file: Buffer): Image {
  if (!file.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw Error('not a PNG');
  let at = 8; let width = 0; let height = 0; let depth = 0; let color = 0; let interlace = 0;
  const data: Buffer[] = [];
  while (at < file.length) {
    const length = file.readUInt32BE(at); const type = file.toString('latin1', at + 4, at + 8); const body = file.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; interlace = body[12]!; }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + length;
  }
  if (depth !== 8 || (color !== 2 && color !== 6) || interlace !== 0) throw Error(`PNG is depth ${depth}, color type ${color}, interlace ${interlace}`);
  const channels = color === 6 ? 4 : 3; const stride = width * channels;
  const raw = inflateSync(Buffer.concat(data));
  const rgba = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels]! : 0; const b = previous[i]!; const c = i >= channels ? previous[i - channels]! : 0; const x = line[i]!;
      let v: number;
      switch (filter) { case 0: v = x; break; case 1: v = x + a; break; case 2: v = x + b; break; case 3: v = x + ((a + b) >> 1); break; case 4: v = x + paeth(a, b, c); break; default: throw Error(`PNG filter ${filter}`); }
      line[i] = v & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      rgba[o] = line[x * channels]!; rgba[o + 1] = line[x * channels + 1]!; rgba[o + 2] = line[x * channels + 2]!; rgba[o + 3] = channels === 4 ? line[x * channels + 3]! : 255;
    }
    previous = line;
  }
  return { width, height, rgba };
}
export function finalPath(out: string, f: Frame, what: string): string {
  expect(f.final, `${what}: the frame names its final PNG by its SHA-256`).toMatch(SHA);
  const path = join(out, `${f.final}.png`);
  expect(sha256(readFileSync(path)), `${what}: the final PNG hashes to its name`).toBe(f.final);
  return path;
}
export const readFinal = (out: string, f: Frame, what: string): Image => decodePng(readFileSync(finalPath(out, f, what)));
export function pixel(image: Image, x: number, y: number): Rgb {
  const o = (y * image.width + x) * 4;
  return [image.rgba[o]!, image.rgba[o + 1]!, image.rgba[o + 2]!];
}
export const hex = (c: readonly number[]): string => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
export function fromHex(h: string): Rgb {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(h);
  if (!m) throw Error(`not a #rrggbb color: ${h}`);
  return [parseInt(m[1]!, 16), parseInt(m[2]!, 16), parseInt(m[3]!, 16)];
}
export const maxDiff = (a: readonly number[], b: readonly number[]): number => Math.max(...[0, 1, 2].map((c) => Math.abs(a[c]! - b[c]!)));
export const multiply = (a: Rgb, b: Rgb): Rgb => [0, 1, 2].map((c) => (a[c]! * b[c]!) / 255) as Rgb;

export function boxShows(img: Image, [bx, by, bw, bh]: Box, inset: number, want: Rgb, what: string): string[] {
  const bad: string[] = []; let n = 0; let all = 0;
  for (let y = by + inset; y < by + bh - inset; y++) for (let x = bx + inset; x < bx + bw - inset; x++) {
    all++;
    const p = pixel(img, x, y);
    if (maxDiff(p, want) > 1) { n++; if (bad.length < 4) bad.push(`(${x}, ${y}) is ${hex(p)}`); }
  }
  return n ? [`${what}: ${n} of ${all} pixels are more than one code value from ${hex(want)}: ${bad.join(', ')}`] : [];
}

const CLEAN = readJson(join(REPO, 'crates', 'deep-canvas-marks', 'looks', 'clean.json')) as JsonObject;
export function flatLook(id: string, colors: Record<string, string>, change: JsonObject = {}): JsonObject {
  const palette = { ...obj(CLEAN['palette'], 'clean look: palette') };
  const roles = { ...obj(CLEAN['roles'], 'clean look: roles') };
  for (const [role, c] of Object.entries(colors)) { palette[`c-${role}`] = c; roles[role] = `c-${role}`; }
  return { ...CLEAN, id, description: `The #3890 acceptance look ${id}.`, palette, roles, ground: { kind: 'flat' }, finish: [], ...change };
}
export const solid = (role: string, order: number): JsonObject => ({ role, halftone: 'solid', offset: [0, 0], order, overprint: 'multiply', anchor: 'plate' });

export function doc2d(id: string, size: readonly [number, number], items: JsonObject[], extra: JsonObject = {}): JsonObject {
  return {
    format: 1, id, profile: 'figure', title: `Fixture ${id}`, description: `The #3890 acceptance fixture ${id}.`, size: [...size], seed: 3890,
    transport: { span: '12s' }, requires: { modules: { effects: '^1' } }, budget: { class: 'showpiece' },
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a1' } },
    items: Object.fromEntries(items.map((i) => [i['id'] as string, i])), ...extra,
  };
}
export const rect = (id: string, order: string, box: Box, role: string): JsonObject =>
  ({ id, kind: 'rect@1', layer: 'main', name: id, order, params: { box, paint: { fill: { role } } } });
export const film2d = (doc: JsonObject, look: JsonValue, extra: JsonObject): JsonObject => ({ call: 'film2d', doc, look, hash: true, ...extra });

export const PACK_DIR = join(REPO, 'packs', 'print-1.0.0');
export const PACKS: JsonValue = [{ id: 'deepbuild/print', dir: PACK_DIR }];
export const packLooks = (): JsonObject => obj(obj(readJson(join(PACK_DIR, 'pack.json')), 'packs/print-1.0.0/pack.json')['looks'], 'the pack\'s looks');
export const SCENE = join(REPO, 'tests', 'acceptance', '152', 'fixtures', 'scene.json');
export const GOLDENS = join(REPO, 'tests', 'acceptance', '152', 'goldens');
export const BASE_GOLDENS = (): JsonObject => obj(readJson(join(HERE, 'fixtures', 'base-goldens.json')), 'fixtures/base-goldens.json');

const git = (...args: string[]): string => execFileSync('git', args, { cwd: REPO, encoding: 'utf8' }).trim();
const SUITE_README = 'tests/acceptance/3890/README.md';
export function mergeBase(): string {
  const base = git('merge-base', 'HEAD', 'origin/main');
  if (spawnSync('git', ['cat-file', '-e', `${base}:${SUITE_README}`], { cwd: REPO }).status !== 0) return base;
  const added = git('log', '--diff-filter=A', '--format=%H', base, '--', SUITE_README).split('\n').filter(Boolean).pop();
  if (!added) throw Error(`${base.slice(0, 12)} holds ${SUITE_README} but no commit added it`);
  return git('rev-parse', `${added}^`);
}
export function releaseDeepGpu(): string {
  const error = cargoBuild(REPO, ['build', '--locked', '--release', '--bin', 'deep-gpu']);
  expect(error, 'the change\'s release deep-gpu builds').toBe('');
  const dir = join(REPO, 'target', 'acceptance-3890-change');
  mkdirSync(dir, { recursive: true });
  const bin = join(dir, 'deep-gpu');
  copyFileSync(join(targetDir(), 'release', 'deep-gpu'), bin);
  return bin;
}
export function baseReleaseDeepGpu(): { sha: string; bin: string } {
  const sha = mergeBase();
  const dir = join(REPO, 'target', 'acceptance-3890-base', sha.slice(0, 12));
  if (!existsSync(join(dir, '.exported'))) {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const tar = join(dir, '..', `${sha.slice(0, 12)}.tar`);
    execFileSync('git', ['archive', '--format=tar', '-o', tar, sha], { cwd: REPO });
    execFileSync('tar', ['-xf', tar, '-C', dir]);
    rmSync(tar, { force: true });
    writeFileSync(join(dir, '.exported'), sha);
  }
  const bin = join(dir, 'deep-gpu-release');
  if (!existsSync(bin)) {
    const error = cargoBuild(dir, ['build', '--locked', '--release', '--bin', 'deep-gpu'], { CARGO_TARGET_DIR: join(dir, 'target') });
    expect(error, `the merge base ${sha.slice(0, 12)}'s release deep-gpu builds`).toBe('');
    copyFileSync(join(dir, 'target', 'release', 'deep-gpu'), bin);
  }
  return { sha, bin };
}
export const median = (xs: number[]): number => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };
