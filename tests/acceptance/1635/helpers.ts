import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { afterEach } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const FIXTURES = join(HERE, 'fixtures');
export const TOOL_SOURCES = join(HERE, 'tool');
export const WORK = join(REPO, 'target', 'acceptance', '1635');
export const BASE_COMMIT = '974eb6fc0';

export const AC = {
  1: 'AC1 #1635.bcaddb95',
  2: 'AC2 #1635.10372f8b',
  3: 'AC3 #1635.7d5ae295',
  4: 'AC4 #1635.52962b27',
  5: 'AC5 #1635.398c2472',
  6: 'AC6 #1635.520e74e4',
  7: 'AC7 #1635.624abe21',
  8: 'AC8 #1635.a3190958',
  9: 'AC9 #1635.b61db971',
  10: 'AC10 #1635.dcea06e4',
} as const;

export const REFERENCE_MACS = ['Mac15,7', 'Mac15,12', 'Mac17,10', 'Mac18,1'];
export const DECODED_CAP = 64 * 1024 * 1024;

export function blocked(reason: string): never {
  throw new Error(`BLOCKED: ${reason}`);
}

export function inconclusive(reason: string): never {
  throw new Error(`INCONCLUSIVE: ${reason}`);
}

export const loadReading = (): string => `load ${loadavg().map((l) => l.toFixed(2)).join(' ')} on ${cpus().length} cores`;

export function onReferenceMac(): void {
  const model = spawnSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8' }).stdout.trim();
  if (!REFERENCE_MACS.includes(model)) inconclusive(`this machine is ${model || 'not a Mac'}, not a reference Mac (${REFERENCE_MACS.join(', ')})`);
}

export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => {
    const d = mkdtempSync(join(tmpdir(), 'deep-1635-'));
    made.push(d);
    return d;
  };
}

export const fixture = (name: string): string => join(FIXTURES, name);
export const fixtureJson = (name: string): JsonObject => JSON.parse(readFileSync(fixture(name), 'utf8')) as JsonObject;

const cargoEnv = (target: string): NodeJS.ProcessEnv => ({
  ...process.env,
  PATH: `/opt/homebrew/opt/rustup/bin:${process.env['PATH'] ?? ''}`,
  CARGO_INCREMENTAL: '0',
  CARGO_PROFILE_DEV_DEBUG: '0',
  CARGO_TARGET_DIR: target,
});

function throttledCargo(cwd: string, target: string, args: string[]): void {
  const run = spawnSync('node', [join(REPO, 'scripts', 'throttle.mjs'), 'build', '--wait', '120', '--', 'cargo', ...args], {
    cwd, encoding: 'utf8', env: cargoEnv(target), maxBuffer: 256 * 1024 * 1024,
  });
  if (run.status === 0) return;
  const tail = (run.stderr ?? '').split('\n').filter((l) => !/Compiling|Blocking|Downloaded|Downloading|Locking|Adding|Updating|Fetching/.test(l)).join('\n').slice(-6000);
  if (/no grant|timed out waiting/i.test(tail)) blocked(`no build grant in 120 minutes: ${tail.slice(-800)}`);
  throw new Error(`cargo ${args.join(' ')} in ${cwd} failed:\n${tail}`);
}

interface ToolSpec { name: string; deps: string[] }
export const WORKER_TOOL: ToolSpec = { name: 'worker', deps: [`deep-codecs = { path = "${join(REPO, 'crates', 'deep-codecs')}" }`] };
export const ENV_TOOL: ToolSpec = {
  name: 'env',
  deps: [
    `deep-scene3d-render = { path = "${join(REPO, 'crates', 'deep-scene3d-render')}" }`,
    `deep-canvas-scene3d = { path = "${join(REPO, 'crates', 'deep-canvas-scene3d')}" }`,
    'serde_json = "1"',
  ],
};

const built = new Map<string, string>();

export function buildTool(spec: ToolSpec): string {
  const hit = built.get(spec.name);
  if (hit !== undefined) return hit;
  const dir = join(WORK, spec.name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'Cargo.toml'), [
    '[package]', `name = "acceptance-1635-${spec.name}"`, 'version = "0.0.0"', 'edition = "2021"', 'publish = false', '',
    '[workspace]', '',
    '[[bin]]', `name = "${spec.name}"`, `path = "${join(TOOL_SOURCES, `${spec.name}.rs`)}"`, '',
    '[dependencies]', ...spec.deps, '',
    '[profile.release]', 'debug = false', '',
  ].join('\n'));
  if (!existsSync(join(dir, 'Cargo.lock'))) copyFileSync(join(REPO, 'Cargo.lock'), join(dir, 'Cargo.lock'));
  const target = join(dir, 'target');
  throttledCargo(dir, target, ['build', '--release', '--bins']);
  const bin = join(target, 'release', spec.name);
  built.set(spec.name, bin);
  return bin;
}

export function buildShow(): string {
  const hit = built.get('deep-show');
  if (hit !== undefined) return hit;
  const target = join(WORK, 'show-target');
  throttledCargo(REPO, target, ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full']);
  const bin = join(target, 'debug', 'deep-show');
  built.set('deep-show', bin);
  return bin;
}

export function runEnv(args: string[], env: NodeJS.ProcessEnv = {}): JsonObject {
  const bin = buildTool(ENV_TOOL);
  const r = spawnSync(bin, args, { encoding: 'utf8', env: { ...process.env, ...env }, maxBuffer: 64 * 1024 * 1024, timeout: 900_000, killSignal: 'SIGKILL' });
  if (r.status !== 0) throw new Error(`env ${args.join(' ')} exited ${r.status ?? r.signal}: ${(r.stderr ?? '').slice(-3000)}`);
  return JSON.parse(r.stdout.trim()) as JsonObject;
}

const PYTHON_PINS = ['OpenEXR==3.4.4', 'numpy==2.2.6', 'pillow==11.3.0'];

export function python(): string {
  const py = join(WORK, 'py', 'bin', 'python');
  if (existsSync(py)) return py;
  const env = { ...process.env, UV_CACHE_DIR: join(WORK, 'uv-cache') };
  const venv = spawnSync('uv', ['venv', '--python', '3.12', join(WORK, 'py')], { encoding: 'utf8', env });
  if (venv.status !== 0) blocked(`uv could not make the reference reader's Python (${venv.error?.message ?? venv.stderr.slice(-800)})`);
  const pip = spawnSync('uv', ['pip', 'install', '--python', py, ...PYTHON_PINS], { encoding: 'utf8', env });
  if (pip.status !== 0) blocked(`uv could not install ${PYTHON_PINS.join(', ')}: ${pip.stderr.slice(-800)}`);
  return py;
}

export interface ExrChannel { dtype: string; shape: number[]; data: Buffer }
export interface ExrPart { name: string; compression: string; type: string; channels: Map<string, ExrChannel> }

export function readExr(path: string, scratch: string): ExrPart[] {
  const out = join(scratch, `read-${Math.random().toString(36).slice(2)}`);
  const r = spawnSync(python(), ['-I', join(TOOL_SOURCES, 'exr_read.py'), path, out], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`the pinned OpenEXR 3.4.4 reader refused ${path}: ${r.stderr.slice(-2000)}`);
  const read = JSON.parse(r.stdout) as { parts: { name: string; compression: string; type: string; channels: Record<string, { dtype: string; shape: number[]; file: string }> }[] };
  return read.parts.map((p) => ({
    name: p.name, compression: p.compression, type: p.type,
    channels: new Map(Object.entries(p.channels).map(([k, c]) => [k, { dtype: c.dtype, shape: c.shape, data: readFileSync(join(out, c.file)) }])),
  }));
}

export function halfToFloat(h: number): number {
  const s = h & 0x8000 ? -1 : 1;
  const e = (h >> 10) & 0x1f;
  const m = h & 0x3ff;
  if (e === 0) return s * m * 2 ** -24;
  if (e === 31) return m === 0 ? s * Infinity : NaN;
  return s * (1 + m / 1024) * 2 ** (e - 15);
}

export function halves(data: Buffer): Float32Array {
  const v = new Float32Array(data.length / 2);
  for (let i = 0; i < v.length; i++) v[i] = halfToFloat(data.readUInt16LE(i * 2));
  return v;
}

export interface WorkerExit { code: number | null; signal: NodeJS.Signals | null }

export class Worker {
  private child: ChildProcessWithoutNullStreams;
  private waiting: ((line: string | null) => void)[] = [];
  private closed: Promise<WorkerExit>;
  exited: WorkerExit | null = null;

  constructor(planted?: string, caps?: JsonObject) {
    const args = [...(caps ? ['--caps', JSON.stringify(caps)] : []), ...(planted ? ['--planted', planted] : [])];
    this.child = spawn(buildTool(WORKER_TOOL), args, { stdio: ['pipe', 'pipe', 'pipe'] });
    this.child.stderr.resume();
    const lines = createInterface({ input: this.child.stdout });
    lines.on('line', (line) => this.waiting.shift()?.(line));
    this.closed = new Promise((resolve) => this.child.on('close', (code, signal) => {
      this.exited = { code, signal };
      for (const w of this.waiting.splice(0)) w(null);
      resolve(this.exited);
    }));
  }

  ask(job: JsonObject): Promise<JsonObject | null> {
    if (this.exited) return Promise.resolve(null);
    return new Promise((resolve) => {
      this.waiting.push((line) => resolve(line === null ? null : ((JSON.parse(line) as JsonObject)['reply'] as JsonObject)));
      this.child.stdin.write(`${JSON.stringify(job)}\n`);
    });
  }

  async close(): Promise<WorkerExit> {
    this.child.stdin.end();
    return this.closed;
  }
}

export async function askOnce(job: JsonObject, planted?: string): Promise<JsonObject> {
  const w = new Worker(planted);
  const reply = await w.ask(job);
  const exit = await w.close();
  if (reply === null) throw new Error(`the decode worker${planted ? ` (--planted ${planted})` : ''} gave no reply to ${JSON.stringify(job)}: it exited ${exit.code ?? exit.signal}`);
  return reply;
}

export interface Measured { reply: JsonObject | null; peakBytes: number; status: number | null; signal: string | null }

export function askMeasured(job: JsonObject, planted?: string): Measured {
  const args = ['-l', buildTool(WORKER_TOOL), ...(planted ? ['--planted', planted] : [])];
  const r = spawnSync('/usr/bin/time', args, { input: `${JSON.stringify(job)}\n`, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 600_000, killSignal: 'SIGKILL' });
  const peak = /(\d+)\s+maximum resident set size/.exec(r.stderr ?? '');
  if (!peak) throw new Error(`/usr/bin/time -l reported no maximum resident set size: ${(r.stderr ?? '').slice(-1500)}`);
  const line = (r.stdout ?? '').split('\n').find((l) => l.trim() !== '');
  return { reply: line ? ((JSON.parse(line) as JsonObject)['reply'] as JsonObject) : null, peakBytes: Number(peak[1]), status: r.status, signal: r.signal };
}

export const refusalOf = (reply: JsonObject | null): JsonObject | null =>
  reply !== null && typeof reply['refused'] === 'object' && reply['refused'] !== null ? (reply['refused'] as JsonObject) : null;

export function streamOf(reply: JsonObject, what: string): JsonObject {
  const s = ((reply['asset'] as JsonObject | undefined)?.['probe'] as JsonObject | undefined)?.['streams'];
  if (!Array.isArray(s) || typeof s[0] !== 'object' || s[0] === null) throw new Error(`${what}: the probe answered no image stream: ${JSON.stringify(reply).slice(0, 1500)}`);
  return s[0] as JsonObject;
}

export interface Pixels { width: number; height: number; rgba: Float32Array }

export async function decodeLinear(path: string, out: string, planted?: string): Promise<Pixels> {
  const reply = await askOnce({ op: 'decode', path, out, format: 'rgba32f' }, planted);
  const stream = ((reply['decoded'] as JsonObject | undefined)?.['streams'] as JsonObject[] | undefined)?.[0];
  if (!stream) throw new Error(`${path}: the decode answered no image stream: ${JSON.stringify(reply).slice(0, 1500)}`);
  const [width, height] = stream['size'] as [number, number];
  const file = ((stream['frames'] as JsonObject[])[0]!['file']) as string;
  const raw = readFileSync(join(out, file));
  if (raw.length !== width * height * 16) throw new Error(`${path}: the rgba32f decode holds ${raw.length} bytes, not ${width} × ${height} × 16`);
  const rgba = new Float32Array(width * height * 4);
  for (let i = 0; i < rgba.length; i++) rgba[i] = raw.readFloatLE(i * 4);
  return { width, height, rgba };
}

export const at = (p: Pixels, x: number, y: number): [number, number, number] => {
  const o = (y * p.width + x) * 4;
  return [p.rgba[o]!, p.rgba[o + 1]!, p.rgba[o + 2]!];
};

export function equirectDir(x: number, y: number, w: number, h: number): [number, number, number] {
  const phi = ((x + 0.5) / w - 0.5) * 2 * Math.PI;
  const theta = ((y + 0.5) / h) * Math.PI;
  return [Math.sin(theta) * Math.sin(phi), Math.cos(theta), -Math.sin(theta) * Math.cos(phi)];
}

export function dirOf(azimuthDeg: number, elevationDeg: number): [number, number, number] {
  const phi = (azimuthDeg * Math.PI) / 180;
  const theta = ((90 - elevationDeg) * Math.PI) / 180;
  return [Math.sin(theta) * Math.sin(phi), Math.cos(theta), -Math.sin(theta) * Math.cos(phi)];
}

export const angleDeg = (a: number[], b: number[]): number => {
  const dot = a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  const n = Math.hypot(a[0]!, a[1]!, a[2]!) * Math.hypot(b[0]!, b[1]!, b[2]!);
  return (Math.acos(Math.min(1, Math.max(-1, dot / n))) * 180) / Math.PI;
};

export function shProjectEquirect(p: Pixels): number[][] {
  const l = Array.from({ length: 9 }, () => [0, 0, 0]);
  let total = 0;
  const dphi = (2 * Math.PI) / p.width;
  const dtheta = Math.PI / p.height;
  for (let y = 0; y < p.height; y++) {
    const w = (Math.cos(y * dtheta) - Math.cos((y + 1) * dtheta)) * dphi;
    for (let x = 0; x < p.width; x++) {
      const b = shBasis(equirectDir(x, y, p.width, p.height));
      const c = at(p, x, y);
      for (let k = 0; k < 9; k++) for (let i = 0; i < 3; i++) l[k]![i]! += c[i]! * b[k]! * w;
      total += w;
    }
  }
  return convolved(l, (4 * Math.PI) / total);
}

export function shBasis([x, y, z]: number[]): number[] {
  return [0.282095, 0.488603 * y!, 0.488603 * z!, 0.488603 * x!, 1.092548 * x! * y!, 1.092548 * y! * z!, 0.315392 * (3 * z! * z! - 1), 1.092548 * x! * z!, 0.546274 * (x! * x! - y! * y!)];
}

export function convolved(l: number[][], norm: number): number[][] {
  const a = [1, 2 / 3, 0.25];
  const band = [0, 1, 1, 1, 2, 2, 2, 2, 2];
  return l.map((c, k) => c.map((v) => v * norm * a[band[k]!]!));
}

export function rgbe([r, g, b]: number[]): [number, number, number, number] {
  const v = Math.max(r!, g!, b!);
  if (v < 1e-32) return [0, 0, 0, 0];
  let e = Math.ceil(Math.log2(v));
  let mant = v / 2 ** e;
  if (mant >= 1) { mant /= 2; e += 1; }
  if (mant < 0.5) { mant *= 2; e -= 1; }
  const scale = (mant * 256) / v;
  return [Math.floor(r! * scale), Math.floor(g! * scale), Math.floor(b! * scale), e + 128];
}

function rleChannel(data: Uint8Array): number[] {
  const out: number[] = [];
  let i = 0;
  const n = data.length;
  while (i < n) {
    let j = i;
    while (j < n && j - i < 127 && data[j] === data[i]) j++;
    if (j - i >= 4) { out.push(128 + (j - i), data[i]!); i = j; continue; }
    let k = i;
    while (k < n && k - i < 128) {
      let r = k;
      while (r < n && r - k < 4 && data[r] === data[k]) r++;
      if (r - k >= 4) break;
      k++;
    }
    out.push(k - i, ...data.subarray(i, k));
    i = k;
  }
  return out;
}

export interface RadianceOptions { rle?: boolean; format?: string; extraHeader?: string[] }

export function radiance(width: number, height: number, pixel: (x: number, y: number) => number[], options: RadianceOptions = {}): Buffer {
  const head = ['#?RADIANCE', `FORMAT=${options.format ?? '32-bit_rle_rgbe'}`, ...(options.extraHeader ?? []), '', `-Y ${height} +X ${width}`, ''].join('\n');
  const chunks: Buffer[] = [Buffer.from(head, 'latin1')];
  const row = new Uint8Array(width * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) row.set(rgbe(pixel(x, y)), x * 4);
    if (options.rle === false) { chunks.push(Buffer.from(row)); continue; }
    const line: number[] = [2, 2, width >> 8, width & 255];
    for (let c = 0; c < 4; c++) {
      const ch = new Uint8Array(width);
      for (let x = 0; x < width; x++) ch[x] = row[x * 4 + c]!;
      line.push(...rleChannel(ch));
    }
    chunks.push(Buffer.from(line));
  }
  return Buffer.concat(chunks);
}

export function writeFile(dir: string, name: string, bytes: Buffer): string {
  const path = join(dir, name);
  writeFileSync(path, bytes);
  return path;
}

export function rgb9e5(word: number): [number, number, number] {
  const e = word >>> 27;
  const scale = 2 ** (e - 15 - 9);
  return [(word & 0x1ff) * scale, ((word >>> 9) & 0x1ff) * scale, ((word >>> 18) & 0x1ff) * scale];
}

export function sunSky(width: number, height: number, sun: { azimuth: number; elevation: number; radius: number; radiance: number; sky: number }, sub: number): (x: number, y: number) => number[] {
  const s = dirOf(sun.azimuth, sun.elevation);
  const cosR = Math.cos((sun.radius * Math.PI) / 180);
  const reach = (sun.radius * Math.PI) / 180 + (2 * Math.PI) / width * 2;
  return (x, y) => {
    const c = equirectDir(x, y, width, height);
    if (Math.acos(Math.min(1, c[0] * s[0] + c[1] * s[1] + c[2] * s[2])) > reach * 2) return [sun.sky, sun.sky, sun.sky];
    let inside = 0;
    for (let j = 0; j < sub; j++) for (let i = 0; i < sub; i++) {
      const d = equirectDir(x * sub + i, y * sub + j, width * sub, height * sub);
      if (d[0] * s[0] + d[1] * s[1] + d[2] * s[2] >= cosR) inside++;
    }
    const v = sun.sky + (sun.radiance - sun.sky) * (inside / (sub * sub));
    return [v, v, v];
  };
}
