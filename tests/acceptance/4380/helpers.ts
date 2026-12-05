import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { afterEach } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const FIXTURES = join(HERE, 'fixtures');
export const TOOL_SOURCES = join(HERE, 'tool');
export const WORK = join(REPO, 'target', 'acceptance', '4380');

export const AC = {
  1: 'AC1 #4380.e3cfe177',
  2: 'AC2 #4380.350422fe',
  3: 'AC3 #4380.b2f69318',
  4: 'AC4 #4380.b430fd10',
} as const;

export const BASE_COMMIT = '6db2698b7';

export function blocked(reason: string): never {
  throw new Error(`BLOCKED: ${reason}`);
}

export function inconclusive(reason: string): never {
  throw new Error(`INCONCLUSIVE: ${reason}`);
}

export const loadReading = (): string => `load ${loadavg().map((l) => l.toFixed(2)).join(' ')} on ${cpus().length} cores`;

export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => {
    const d = mkdtempSync(join(tmpdir(), 'deep-4380-'));
    made.push(d);
    return d;
  };
}

export const cargoEnv = (): NodeJS.ProcessEnv => ({
  ...process.env,
  PATH: `/opt/homebrew/opt/rustup/bin:${process.env['PATH'] ?? ''}`,
  CARGO_INCREMENTAL: '0',
  CARGO_PROFILE_DEV_DEBUG: '0',
});

export interface ToolSpec { name: string; bins: string[]; deps: string[] }

export const MAPS_TOOL: ToolSpec = {
  name: 'maps',
  bins: ['maps'],
  deps: [
    `deep-codecs = { path = "${join(REPO, 'crates', 'deep-codecs')}" }`,
    'basisu_c_sys = { version = "=0.9.1", features = ["extra", "encoder"] }',
    'texture2ddecoder = "=0.1.2"',
    'serde_json = "1"',
  ],
};

export const REVERB_TOOL: ToolSpec = {
  name: 'reverb',
  bins: ['reverb'],
  deps: [
    `deep-canvas-media = { path = "${join(REPO, 'crates', 'deep-canvas-media')}" }`,
    `deep-canvas = { path = "${join(REPO, 'crates', 'deep-canvas')}" }`,
    'serde_json = { version = "1", features = ["preserve_order", "float_roundtrip"] }',
  ],
};

export const codecToolManifest = (codecsPath: string, binPath: string): string => [
  '[package]', 'name = "acceptance-4380-codec"', 'version = "0.0.0"', 'edition = "2021"', 'publish = false', '',
  '[workspace]', '',
  '[[bin]]', 'name = "codec"', `path = "${binPath}"`, '',
  '[dependencies]', `deep-codecs = { path = "${codecsPath}" }`, 'serde_json = "1"', '',
].join('\n');

function manifest(spec: ToolSpec): string {
  return [
    '[package]', `name = "acceptance-4380-${spec.name}"`, 'version = "0.0.0"', 'edition = "2021"', 'publish = false', '',
    '[workspace]', '',
    ...spec.bins.flatMap((b) => ['[[bin]]', `name = "${b}"`, `path = "${join(TOOL_SOURCES, `${b}.rs`)}"`, '']),
    '[dependencies]', ...spec.deps, '',
    '[profile.release]', 'debug = false', '',
  ].join('\n');
}

const built = new Map<string, string>();

export function buildTool(spec: ToolSpec): string {
  const hit = built.get(spec.name);
  if (hit !== undefined) return hit;
  const dir = join(WORK, spec.name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'Cargo.toml'), manifest(spec));
  if (!existsSync(join(dir, 'Cargo.lock'))) copyFileSync(join(REPO, 'Cargo.lock'), join(dir, 'Cargo.lock'));
  const target = join(dir, 'target');
  const run = spawnSync('node', [join(REPO, 'scripts', 'throttle.mjs'), 'build', '--wait', '120', '--', 'cargo', 'build', '--release', '--bins'], {
    cwd: dir, encoding: 'utf8', env: { ...cargoEnv(), CARGO_TARGET_DIR: target }, maxBuffer: 256 * 1024 * 1024,
  });
  if (run.status !== 0) {
    const tail = (run.stderr ?? '').split('\n').filter((l) => !/Compiling|Blocking|Downloaded|Downloading|Locking|Adding|Updating|Fetching/.test(l)).join('\n').slice(-5000);
    const unreachable = /failed to (download|get|load source)|could not (resolve|connect)|no matching package named `(basisu_c_sys|texture2ddecoder)`/i.test(run.stderr ?? '');
    if (unreachable) blocked(`the ${spec.name} test tool could not fetch a crate it needs (the C++ reference transcoder basisu_c_sys 0.9.1 or the block decoder texture2ddecoder 0.1.2): ${tail.slice(-1500)}`);
    throw new Error(`the ${spec.name} test tool does not build against this tree (cargo build --release in ${dir}):\n${tail}`);
  }
  const bin = join(target, 'release', spec.bins[0]!);
  built.set(spec.name, bin);
  return bin;
}

export function runTool(bin: string, args: string[], env: NodeJS.ProcessEnv = {}): JsonObject {
  const r = spawnSync(bin, args, { encoding: 'utf8', env: { ...process.env, ...env }, maxBuffer: 256 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  if (r.status !== 0) throw new Error(`${bin.split('/').pop()} ${args.join(' ')} exited ${r.status ?? r.signal}: ${(r.stderr ?? '').slice(-3000)}`);
  const line = r.stdout.trim().split('\n').pop() ?? '';
  return JSON.parse(line) as JsonObject;
}

export interface MapCase { codec: 'uastc' | 'etc1s'; role: 'color' | 'normal' | 'single'; blocks: 'bc' | 'astc'; format: string; channels: number[] }

export const MAP_SIZE = 128;

export const MAP_CASES: MapCase[] = (['uastc', 'etc1s'] as const).flatMap((codec) => [
  { codec, role: 'color', blocks: 'bc', format: 'bc7-rgba-unorm-srgb', channels: [0, 1, 2, 3] },
  { codec, role: 'normal', blocks: 'bc', format: 'bc5-rg-unorm', channels: [0, 1] },
  { codec, role: 'single', blocks: 'bc', format: 'bc4-r-unorm', channels: [0] },
  { codec, role: 'color', blocks: 'astc', format: 'astc-4x4-unorm-srgb', channels: [0, 1, 2, 3] },
  { codec, role: 'normal', blocks: 'astc', format: 'astc-4x4-unorm', channels: [0, 1] },
  { codec, role: 'single', blocks: 'astc', format: 'astc-4x4-unorm', channels: [0] },
] satisfies MapCase[]);

export const fixtureKtx2 = (codec: string, role: string): string => join(FIXTURES, `${codec}-${role}.ktx2`);
export const fixtureReference = (c: Pick<MapCase, 'codec' | 'role' | 'blocks'>): string => join(FIXTURES, `${c.codec}-${c.role}-${c.blocks}.reference.rgba.gz`);
export const readReference = (c: MapCase): Uint8Array => gunzipSync(readFileSync(fixtureReference(c)));

export const fullChain = (w: number, h: number): number => 32 - Math.clz32(Math.max(w, h, 1));

export function chainBytes(format: string, w: number, h: number): number {
  const per = format.startsWith('bc4') ? 8 : 16;
  let sum = 0;
  for (let l = 0; l < fullChain(w, h); l++) sum += Math.ceil(Math.max(w >> l, 1) / 4) * Math.ceil(Math.max(h >> l, 1) / 4) * per;
  return sum;
}

export function rgbaChainBytes(w: number, h: number): number {
  let sum = 0;
  for (let l = 0; l < fullChain(w, h); l++) sum += Math.max(w >> l, 1) * Math.max(h >> l, 1) * 4;
  return sum;
}

export function levelPsnr(ours: Uint8Array, reference: Uint8Array, size: number, channels: number[]): number[] {
  const out: number[] = [];
  let at = 0;
  for (let l = 0; l < fullChain(size, size); l++) {
    const n = Math.max(size >> l, 1) ** 2;
    let se = 0;
    for (let i = 0; i < n; i++) for (const c of channels) se += (ours[(at + i) * 4 + c]! - reference[(at + i) * 4 + c]!) ** 2;
    const mse = se / (n * channels.length);
    out.push(mse === 0 ? Infinity : 10 * Math.log10((255 * 255) / mse));
    at += n;
  }
  return out;
}

export interface TranscodeRun { failures: string[]; readings: string[] }

export function transcodeFailures(bin: string, cases: MapCase[], out: string, env: NodeJS.ProcessEnv = {}): TranscodeRun {
  const failures: string[] = [];
  const readings: string[] = [];
  for (const c of cases) {
    const name = `${c.codec} ${c.role} → ${c.format}`;
    const blocksFile = join(out, `${c.codec}-${c.role}-${c.blocks}.blocks`);
    const reply = runTool(bin, ['ready', c.role, c.blocks, fixtureKtx2(c.codec, c.role), blocksFile], env);
    if (reply['format'] !== c.format) { failures.push(`${name}: the transcoder chose ${JSON.stringify(reply['format'])}, not ${c.format}`); continue; }
    const mips = Number(reply['mips']);
    if (mips !== fullChain(MAP_SIZE, MAP_SIZE)) failures.push(`${name}: the mip chain has ${mips} levels, not the full chain's ${fullChain(MAP_SIZE, MAP_SIZE)} (a dropped mip level)`);
    const want = chainBytes(c.format, MAP_SIZE, MAP_SIZE);
    const got = readFileSync(blocksFile).length;
    if (got !== want) failures.push(`${name}: the mip chain holds ${got} B, not the ${want} B a full ${MAP_SIZE} px chain of 4 × 4 blocks holds (a dropped mip level)`);
    if (mips !== fullChain(MAP_SIZE, MAP_SIZE) || got !== want) continue;
    const decoded = join(out, `${c.codec}-${c.role}-${c.blocks}.rgba`);
    runTool(bin, ['decode', c.format, String(MAP_SIZE), String(MAP_SIZE), String(mips), blocksFile, decoded]);
    const psnr = levelPsnr(readFileSync(decoded), readReference(c), MAP_SIZE, c.channels);
    const worst = Math.min(...psnr);
    readings.push(`${name}: PSNR per level ${psnr.map((p) => (p === Infinity ? 'inf' : p.toFixed(1))).join(' ')} dB`);
    if (!(worst >= 40)) failures.push(`${name}: level ${psnr.indexOf(worst)} reads ${worst.toFixed(2)} dB against the C++ reference transcoder's decode, under 40 dB (channels ${c.channels.map((i) => 'RGBA'[i]).join('')}: swapped or wrong channels)`);
  }
  return { failures, readings };
}

export interface LockPackage { name: string; version: string; dependencies: string[] }

export function lockPackages(text: string): LockPackage[] {
  return text.split(/\n\[\[package\]\]\n/).slice(1).map((block) => {
    const name = /^name = "([^"]+)"/m.exec(block)?.[1] ?? '';
    const version = /^version = "([^"]+)"/m.exec(block)?.[1] ?? '';
    const deps = /^dependencies = \[\n([\s\S]*?)\n\]/m.exec(block)?.[1] ?? '';
    return { name, version, dependencies: [...deps.matchAll(/"([^" ]+)/g)].map((m) => m[1]!) };
  });
}

export function closureOf(packages: LockPackage[], root: string): Set<string> {
  const seen = new Set<string>();
  const todo = [root];
  while (todo.length) {
    const n = todo.pop()!;
    if (seen.has(n)) continue;
    seen.add(n);
    for (const p of packages.filter((x) => x.name === n)) todo.push(...p.dependencies);
  }
  return seen;
}

export function basisFailures(lockText: string, codecsManifest: string): string[] {
  const packages = lockPackages(lockText);
  const failures: string[] = [];
  for (const p of packages.filter((x) => x.name === 'basisu_c_sys' || x.name === 'basisu_wasm_libcxx')) failures.push(`Cargo.lock still holds ${p.name} ${p.version}`);
  const codecs = closureOf(packages, 'deep-codecs');
  const builds = packages.filter((p) => codecs.has(p.name) && p.dependencies.includes('cc') && /basis/i.test(p.name));
  for (const p of builds) failures.push(`deep-codecs still compiles the transcoder's C or C++ through cc in ${p.name}`);
  if (/^\s*basisu_c_sys\b/m.test(codecsManifest)) failures.push('crates/deep-codecs/Cargo.toml still depends on basisu_c_sys');
  return failures;
}

export function ffmpegFailures(lockText: string): string[] {
  return lockPackages(lockText).filter((p) => /ffmpeg|^ffav|libav|rsmpeg|^ac-ffmpeg/i.test(p.name)).map((p) => `Cargo.lock holds ${p.name} ${p.version}, an FFmpeg binding`);
}

export const gitShow = (rev: string, path: string): string => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  const r = spawnSync('git', ['show', `${rev}:${path}`], { cwd: REPO, encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) blocked(`git show ${rev}:${path} failed: ${r.stderr.trim()}`);
  return r.stdout;
};

export interface Av1Fixture { file: string; size: [number, number]; timescale: number; pts: number[] }

export const av1Fixture = (): Av1Fixture => {
  const j = JSON.parse(readFileSync(join(FIXTURES, 'av1-64.json'), 'utf8')) as { file: string; size: [number, number]; timescale: number; pts: number[] };
  return { ...j, file: join(FIXTURES, j.file) };
};

export const FLICKS = 705_600_000n;

export function ptsFailures(frames: JsonValue[] | undefined, timescale: number, pts: number[], what: string): string[] {
  if (!Array.isArray(frames)) return [`${what}: the decode reply names no frames`];
  const failures: string[] = [];
  if (frames.length !== pts.length) failures.push(`${what}: ${frames.length} frames decoded, not ${pts.length}`);
  frames.forEach((f, i) => {
    const want = pts[i];
    const got = (f as JsonObject)?.['pts'];
    if (want === undefined) return;
    if (!Array.isArray(got) || got.length !== 2 || typeof got[0] !== 'number' || typeof got[1] !== 'number' || got[1] <= 0) { failures.push(`${what}: frame ${i}'s pts is ${JSON.stringify(got)}, not an exact rational`); return; }
    const [n, d] = [BigInt(got[0]), BigInt(got[1])];
    if (n * BigInt(timescale) !== BigInt(want) * d) failures.push(`${what}: frame ${i} is presented at ${n}/${d}, not ${want}/${timescale} (${(BigInt(want) * FLICKS) / BigInt(timescale)} flicks and a remainder of ${(BigInt(want) * FLICKS) % BigInt(timescale)}/${timescale})`);
  });
  return failures;
}

export const rustChannel = (): string => {
  const c = /channel\s*=\s*"([^"]+)"/.exec(readFileSync(join(REPO, 'rust-toolchain.toml'), 'utf8'))?.[1];
  if (!c) throw new Error('rust-toolchain.toml names no channel');
  return c;
};

let image: string[] = [];
export const linuxImage = (): string => image.join(' ');

function nativeRustImage(machine: string): string[] {
  const arch = ({ aarch64: 'arm64', x86_64: 'amd64' } as Record<string, string>)[machine] ?? machine;
  const ids = docker(['images', '--filter', 'reference=rust', '--format', '{{.ID}}'], undefined, 30_000).stdout.split('\n').filter((x) => x !== '');
  for (const id of [...new Set(ids)]) {
    if (docker(['image', 'inspect', '--format', '{{.Architecture}}', id], undefined, 30_000).stdout.trim() !== arch) continue;
    const v = docker(['run', '--rm', '--platform', `linux/${arch}`, id, 'cargo', '--version'], undefined, 120_000);
    if (v.status === 0 && v.stdout.includes(` ${rustChannel()} `)) return ['--platform', `linux/${arch}`, id];
  }
  return [];
}

export interface Shell { status: number | null; stdout: string; stderr: string }

export function docker(args: string[], input?: string, timeoutMs = 1_800_000): Shell {
  const r = spawnSync('docker', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: timeoutMs, killSignal: 'SIGKILL', ...(input !== undefined ? { input } : {}) });
  if (r.error) return { status: null, stdout: '', stderr: r.error.message };
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

const LINUX = join(WORK, 'linux');
const linuxMounts = (): string[] => [`${REPO}:/src:ro`, `${LINUX}:/work`, `${join(LINUX, 'registry')}:/usr/local/cargo/registry`].flatMap((m) => ['-v', m]);

let linuxBuilt: string | null = null;

export function linuxCodecTool(): void {
  if (linuxBuilt === '') return;
  if (linuxBuilt !== null) throw new Error(linuxBuilt);
  const info = docker(['info', '--format', '{{.OSType}}/{{.Architecture}}'], undefined, 30_000);
  if (info.status !== 0 || !info.stdout.startsWith('linux/')) blocked(`Docker is unreachable from this Mac (docker info: ${info.stderr.trim().split('\n').pop() ?? ''}); the Linux leg runs in a Linux container`);
  image = nativeRustImage(info.stdout.trim().split('/')[1] ?? '');
  if (image.length === 0) blocked(`Docker (${info.stdout.trim()}) has no local Rust ${rustChannel()} image of its own architecture; this suite pulls nothing: docker pull rust:${rustChannel()}-slim-bookworm`);
  for (const d of ['codec', 'registry', 'out']) mkdirSync(join(LINUX, d), { recursive: true });
  writeFileSync(join(LINUX, 'codec', 'Cargo.toml'), codecToolManifest('/src/crates/deep-codecs', '/src/tests/acceptance/4380/tool/codec.rs'));
  if (!existsSync(join(LINUX, 'codec', 'Cargo.lock'))) copyFileSync(join(REPO, 'Cargo.lock'), join(LINUX, 'codec', 'Cargo.lock'));
  const fetched = docker(['run', '--rm', ...linuxMounts(), '-w', '/work/codec', ...image, 'cargo', 'fetch']);
  if (fetched.status !== 0) blocked(`cargo fetch in ${linuxImage()} could not get the crate sources: ${fetched.stderr.slice(-1500)}`);
  const build = docker(['run', '--rm', ...linuxMounts(), '-w', '/work/codec', '-e', 'CARGO_TARGET_DIR=/work/target', '-e', 'CARGO_INCREMENTAL=0', ...image, 'cargo', 'build', '--offline', '--release']);
  if (build.status !== 0) {
    linuxBuilt = `the codec test tool does not build for Linux in ${linuxImage()}: ${build.stderr.split('\n').filter((l) => !/Compiling|Downloaded/.test(l)).join('\n').slice(-4000)}`;
    throw new Error(linuxBuilt);
  }
  linuxBuilt = '';
}

export const LINUX_FIXTURES = '/src/tests/acceptance/4380/fixtures';
export const LINUX_OUT = '/work/out';

export function linuxJobs(jobs: JsonObject[], planted?: string): { replies: JsonObject[]; devices: string } {
  const script = `ls /dev/dri 2>/dev/null; echo ---; /work/target/release/codec ${planted ? `--planted ${planted}` : ''}`;
  const r = docker(['run', '--rm', '-i', ...linuxMounts(), ...image, 'sh', '-c', script], `${jobs.map((j) => JSON.stringify(j)).join('\n')}\n`, 900_000);
  if (r.status !== 0) throw new Error(`the codec tool failed in ${linuxImage()}: ${r.stderr.slice(-3000)}`);
  const [devices, rest] = r.stdout.split('---\n');
  const replies = (rest ?? '').trim().split('\n').filter((l) => l !== '').map((l) => JSON.parse(l) as JsonObject);
  return { replies, devices: (devices ?? '').trim() };
}

export function linuxLinkedLibraries(): string {
  const r = docker(['run', '--rm', ...linuxMounts(), ...image, 'ldd', '/work/target/release/codec'], undefined, 120_000);
  if (r.status !== 0) throw new Error(`ldd failed on the Linux codec tool: ${r.stderr}`);
  return r.stdout;
}

export const decodedVideo = (reply: JsonObject): JsonObject | undefined =>
  ((reply['decoded'] as JsonObject | undefined)?.['streams'] as JsonObject[] | undefined)?.find((s) => s['type'] === 'video');

export const decoderName = (reply: JsonObject): string =>
  String(((reply['asset'] as JsonObject | undefined)?.['decoder'] as JsonObject | undefined)?.['name'] ?? JSON.stringify(reply).slice(0, 400));
