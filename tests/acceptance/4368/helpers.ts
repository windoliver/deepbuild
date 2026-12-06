import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { availableParallelism, loadavg, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const BASE = 'd26dfa8e4';

export function obj(value: JsonValue | undefined, what: string): JsonObject {
  expect(typeof value === 'object' && value !== null && !Array.isArray(value), `${what} is an object, got ${JSON.stringify(value)?.slice(0, 800)}`).toBe(true);
  return value as JsonObject;
}
export function arr(value: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(value), `${what} is an array, got ${JSON.stringify(value)?.slice(0, 800)}`).toBe(true);
  return value as JsonValue[];
}
export function num(value: JsonValue | undefined, what: string): number {
  expect(typeof value === 'number' && Number.isFinite(value), `${what} is a finite number, got ${JSON.stringify(value)?.slice(0, 200)}`).toBe(true);
  return value as number;
}
export function str(value: JsonValue | undefined, what: string): string {
  expect(typeof value, `${what} is a string, got ${JSON.stringify(value)?.slice(0, 800)}`).toBe('string');
  return value as string;
}
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');

export interface Build { bin: string; features?: string[] }
const keyOf = (b: Build): string => `${b.bin}${b.features?.length ? `+${b.features.join(',')}` : ''}`;
const cargoArgs = (b: Build): string[] => ['build', '--locked', '--bin', b.bin, ...(b.features?.length ? ['--features', b.features.join(',')] : [])];
export const CARGO_ENV = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };

export const RENDER: Build = { bin: 'deep-canvas-render' };
export const DEEP_GPU: Build = { bin: 'deep-gpu' };
export const DEEP_GPU_METER: Build = { bin: 'deep-gpu', features: ['test-meter'] };

function cargoBuild(b: Build): string {
  const run = spawnSync('cargo', cargoArgs(b), { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: CARGO_ENV });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${cargoArgs(b).join(' ')} failed:\n${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download/.test(l)).join('\n').slice(0, 4000)}`;
  return '';
}

export function useBuilds(builds: readonly Build[]): { bin: (b: Build) => string } {
  let dir = '';
  const made = new Map<string, { bin: string; error: string }>();
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-4368-bins-'));
    for (const b of builds) {
      const error = cargoBuild(b);
      const bin = join(dir, keyOf(b).replace(/[^A-Za-z0-9_-]/g, '_'));
      if (error === '') copyFileSync(join(REPO, 'target', 'debug', b.bin), bin);
      made.set(keyOf(b), { bin, error });
    }
  }, 3_600_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return {
    bin(b: Build): string {
      const entry = made.get(keyOf(b));
      if (!entry) throw Error(`the file didn't list the build ${keyOf(b)}`);
      expect(entry.error, `the binary builds: cargo ${cargoArgs(b).join(' ')}`).toBe('');
      return entry.bin;
    },
  };
}

export function useDir(prefix: string): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), prefix)); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export function answers(bin: string, args: string[], inputs: JsonValue[], timeoutMs = 1_800_000): JsonObject[] {
  const run = spawnSync(bin, args, { cwd: REPO, input: `${inputs.map((v) => JSON.stringify(v)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: timeoutMs, killSignal: 'SIGKILL' });
  const shown = `${bin.split('/').pop()} ${args.join(' ')}`;
  expect(run.error && (run.error as NodeJS.ErrnoException).code !== 'EPIPE' ? run.error : undefined, `${shown} ran within its timeout`).toBeUndefined();
  expect(run.status, `${shown} exited 0; stdout: ${run.stdout.slice(0, 1500)}; stderr: ${run.stderr.slice(-2000)}`).toBe(0);
  const lines = run.stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${shown}: one answer per input line; stdout: ${run.stdout.slice(0, 1500)}`).toBe(inputs.length);
  return lines.map((l, i) => obj(JSON.parse(l) as JsonValue, `${shown}: answer ${i}`));
}

export function gpuReplies(bin: string, out: string, calls: JsonObject[], args: string[] = []): JsonObject[] {
  const [answer] = answers(bin, ['run', ...args], [{ out, calls }]);
  expect(answer!['ok'], `deep-gpu run ${args.join(' ')} answered ok: ${JSON.stringify(answer).slice(0, 2000)}`).toBe(true);
  const replies = arr(answer!['replies'], 'replies');
  expect(replies.length, 'one reply per call').toBe(calls.length);
  return replies.map((r, i) => obj(r, `reply ${i} (${String(calls[i]!['call'])})`));
}

export function lockedVersions(name: string): string[] {
  const lock = readFileSync(join(REPO, 'Cargo.lock'), 'utf8');
  return [...lock.matchAll(/\[\[package\]\]\nname = "([^"]+)"\nversion = "([^"]+)"/g)].filter((m) => m[1] === name).map((m) => m[2]!);
}

export interface Image { width: number; height: number; rgba: Uint8Array }

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
export function decodePng(file: Buffer): Image {
  let at = 8; let width = 0; let height = 0; let color = 0;
  const data: Buffer[] = [];
  while (at < file.length) {
    const length = file.readUInt32BE(at);
    const type = file.toString('latin1', at + 4, at + 8);
    const body = file.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); color = body[9]!; if (body[8] !== 8 || body[12] !== 0) throw Error('8-bit, non-interlaced PNGs only'); }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + length;
  }
  const channels = color === 6 ? 4 : 3;
  const stride = width * channels;
  const raw = inflateSync(Buffer.concat(data));
  const rgba = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels]! : 0; const b = previous[i]!; const c = i >= channels ? previous[i - channels]! : 0;
      const f = [0, a, b, (a + b) >> 1, paeth(a, b, c)][filter];
      if (f === undefined) throw Error(`PNG filter ${filter}`);
      line[i] = (line[i]! + f) & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      for (let k = 0; k < 3; k++) rgba[o + k] = line[x * channels + k]!;
      rgba[o + 3] = channels === 4 ? line[x * channels + 3]! : 255;
    }
    previous = line;
  }
  return { width, height, rgba };
}
export const px = (im: Image, x: number, y: number): number[] => [...im.rgba.subarray((y * im.width + x) * 4, (y * im.width + x) * 4 + 4)];

export function outPng(out: string, hash: JsonValue | undefined, what: string): Image {
  const h = str(hash, `${what}: its hash`);
  const path = join(out, `${h}.png`);
  expect(existsSync(path), `${what}: ${h}.png is in the out folder`).toBe(true);
  const bytes = readFileSync(path);
  expect(sha256(bytes), `${what}: the file hashes to its name`).toBe(h);
  return decodePng(bytes);
}

const toLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
export function oklab(p: readonly number[]): [number, number, number] {
  const [r, g, b] = [p[0]!, p[1]!, p[2]!].map((v) => toLinear(v / 255)) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
export const deltaEOK = (a: readonly number[], b: readonly number[]): number => {
  const [p, q] = [oklab(a), oklab(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
};

export interface Mismatch { pixels: number; worst: number; at: [number, number] | null; worstDeltaEOK: number }
export function compareToGolden(drawn: Image, golden: Image): Mismatch {
  expect([drawn.width, drawn.height], 'the GPU picture is the golden\'s size').toEqual([golden.width, golden.height]);
  let pixels = 0; let worst = 0; let at: [number, number] | null = null; let worstDeltaEOK = 0;
  for (let y = 0; y < golden.height; y++) for (let x = 0; x < golden.width; x++) {
    const a = px(drawn, x, y); const b = px(golden, x, y);
    const d = Math.max(...a.map((v, i) => Math.abs(v - b[i]!)));
    if (d > 1) pixels++;
    if (d > worst) { worst = d; at = [x, y]; }
    worstDeltaEOK = Math.max(worstDeltaEOK, deltaEOK(a, b));
  }
  return { pixels, worst, at, worstDeltaEOK };
}

export const LOOK: JsonObject = {
  light: {
    ground: [255, 255, 255], ink: [24, 26, 31], panel: [214, 218, 224], accent: [26, 163, 200],
    black: [0, 0, 0], white: [255, 255, 255], 'ramp.0': [0, 0, 0], 'ramp.1': [200, 120, 40], 'ramp.2': [40, 90, 230],
  },
};
const MAIN = { main: { writer: 'agent-a', title: 'Main', order: 'a1' } };
const item = (id: string, kind: string, order: string, params: JsonObject, extra: JsonObject = {}): JsonObject => ({ id, kind, layer: 'main', name: id, order, params, ...extra });

export type MaskFixture = 'alpha' | 'luminance' | 'feather' | 'oklab';
export const MASK_BOX = [40, 30, 160, 100];

export function maskDoc(kind: MaskFixture): JsonObject {
  const back = item('back', 'rect@1', 'a0', { box: [0, 0, 240, 160], paint: { fill: { role: 'panel' } } });
  const under = item('under', 'rect@1', 'a2', { box: [0, 0, 240, 160], paint: { fill: { role: 'accent' } } }, { parent: 'cut' });
  const masks: Record<Exclude<MaskFixture, 'oklab'>, JsonObject> = {
    alpha: { shape: 'rect', box: MASK_BOX, mode: 'alpha', paint: { fill: { gradient: { kind: 'linear', stops: [{ at: 0, role: 'white', opacity: 0 }, { at: 1, role: 'white', opacity: 1 }] } } }, applies_to: 'children' },
    luminance: { shape: 'rect', box: MASK_BOX, mode: 'luminance', paint: { fill: { gradient: { kind: 'linear', stops: [{ at: 0, role: 'black' }, { at: 1, role: 'white' }] } } }, applies_to: 'children' },
    feather: { shape: 'rect', box: MASK_BOX, feather: 8, applies_to: 'children' },
  };
  const items: JsonObject = kind === 'oklab'
    ? { back, ramp: item('ramp', 'rect@1', 'a1', { box: [0, 0, 240, 160], paint: { fill: { gradient: { kind: 'linear', stops: [{ at: 0, role: 'ramp.0' }, { at: 0.5, role: 'ramp.1' }, { at: 1, role: 'ramp.2' }] } } } }) }
    : { back, cut: item('cut', 'mask@1', 'a1', masks[kind]), under };
  return { format: 1, id: `mask-4368-${kind}`, profile: 'figure', title: `A ${kind} fixture`, description: `The ${kind} fixture of the #4368 acceptance tests.`, size: [240, 160], layers: MAIN, items };
}

function f32Column(values: number[]): JsonObject {
  const b = Buffer.alloc(values.length * 4);
  values.forEach((v, i) => b.writeFloatLE(v, i * 4));
  return { dtype: 'f32', len: values.length, data: b.toString('base64') };
}

export const VIEW_SIZE: [number, number] = [1600, 1000];
export function tenThousandMarksDoc(): JsonObject {
  const x: number[] = []; const y: number[] = []; const x2: number[] = []; const y2: number[] = [];
  for (let i = 0; i < 10_000; i++) {
    const c = i % 100; const r = Math.floor(i / 100);
    x.push(c * 16); y.push(r * 10); x2.push(c * 16 + 12); y2.push(r * 10 + 7);
  }
  return {
    format: 1, id: 'marks-4368', profile: 'figure', title: 'Ten thousand marks', description: 'A data view of 10,000 rect marks.', size: VIEW_SIZE, layers: MAIN,
    items: {
      back: item('back', 'rect@1', 'a0', { box: [0, 0, VIEW_SIZE[0], VIEW_SIZE[1]], paint: { fill: { role: 'ground' } } }),
      marks: item('marks', 'marks@1', 'a1', {
        mark: 'rect', n: 10_000, columns: { x: f32Column(x), y: f32Column(y), x2: f32Column(x2), y2: f32Column(y2) },
        encode: { x: { column: 'x' }, y: { column: 'y' }, x2: { column: 'x2' }, y2: { column: 'y2' } }, paint: { fill: { role: 'accent' } },
      }),
    },
  };
}

const REFERENCE_MACS = [
  { model: 'Mac15,7', chip: 'Apple M3 Pro' }, { model: 'Mac15,12', chip: 'Apple M3' }, { model: 'Mac17,10', chip: 'Apple M5 Max' },
];
const sysctl = (name: string): string => spawnSync('sysctl', ['-n', name], { encoding: 'utf8' }).stdout.trim();

export function inconclusive(reason: string, readings: string[] = []): never {
  expect.fail(`INCONCLUSIVE: ${reason}${readings.length ? `\n${readings.join('\n')}` : ''}`);
}
export function needsMac(): void {
  if (process.platform !== 'darwin') inconclusive(`this part draws on the Mac's Metal device; platform ${process.platform}`);
}
export function notReferenceMac(): string | null {
  if (process.platform !== 'darwin') return `platform ${process.platform}`;
  const model = sysctl('hw.model'); const chip = sysctl('machdep.cpu.brand_string');
  return REFERENCE_MACS.some((m) => m.model === model && m.chip === chip) ? null : `not a reference Mac: ${model} / ${chip}`;
}
export function loadReading(): { text: string; loaded: boolean } {
  const [one] = loadavg(); const cores = availableParallelism();
  return { text: `1-minute load ${one!.toFixed(1)} on ${cores} cores`, loaded: one! > cores / 2 };
}
export function percentile(xs: number[], q: number): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil(q * s.length) - 1))]!;
}
export function judge(runs: number[], limit: number): 'PASS' | 'FAIL' | 'INCONCLUSIVE' {
  if (runs.every((r) => r <= limit)) return 'PASS';
  const margin = Math.max(0.05, (Math.max(...runs) - Math.min(...runs)) / Math.max(Math.min(...runs), 1e-9));
  return runs.every((r) => r > limit * (1 + margin)) ? 'FAIL' : 'INCONCLUSIVE';
}

export const PLATFORM_CFG = /cfg!?\s*\(\s*(?:not\s*\(\s*|any\s*\(\s*|all\s*\(\s*)*(?:target_os|target_vendor|target_family|target_env|windows|unix)\b/;
export function platformShaderForks(rustSources: { path: string; text: string }[]): string[] {
  const forks: string[] = [];
  for (const { path, text } of rustSources) {
    const lines = text.split('\n');
    const fileCfg = lines.some((l) => /^\s*#!\[cfg/.test(l) && PLATFORM_CFG.test(l));
    lines.forEach((line, i) => {
      if (!/include_str!\s*\(\s*"[^"]+\.wgsl"\s*\)|include_wgsl!|ShaderSource::Wgsl/.test(line)) return;
      const near = lines.slice(Math.max(0, i - 4), i + 1).join('\n');
      if (fileCfg || PLATFORM_CFG.test(near)) forks.push(`${path}:${i + 1}: ${line.trim()}`);
    });
  }
  return forks;
}

const toEncoded = (c: number): number => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
function fromOklab([L, a, b]: readonly number[]): number[] {
  const l = (L! + 0.3963377774 * a! + 0.2158037573 * b!) ** 3;
  const m = (L! - 0.1055613458 * a! - 0.0638541728 * b!) ** 3;
  const s = (L! - 0.0894841775 * a! - 1.291485548 * b!) ** 3;
  const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return rgb.map((v) => Math.max(0, Math.min(1, toEncoded(v))) * 255);
}
export function exactOklabRamp(stops: readonly (readonly number[])[], t: number): number[] {
  const n = stops.length - 1;
  const k = Math.min(n - 1, Math.floor(t * n));
  const u = t * n - k;
  const [p, q] = [oklab(stops[k]!), oklab(stops[k + 1]!)];
  return fromOklab(p.map((v, i) => v + (q[i]! - v) * u));
}
export const RAMP_STOPS = [[0, 0, 0], [200, 120, 40], [40, 90, 230]];
export function rampExcess(image: Image): { worst: number; at: number } {
  let worst = 0; let at = -1;
  for (let x = 0; x < image.width; x++) {
    const exact = exactOklabRamp(RAMP_STOPS, (x + 0.5) / image.width);
    const rounding = deltaEOK(exact.map(Math.round), exact);
    for (let y = 0; y < image.height; y++) {
      const excess = deltaEOK(px(image, x, y), exact) - rounding;
      if (excess > worst) { worst = excess; at = x; }
    }
  }
  return { worst, at };
}
