import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V3 = [number, number, number];
export type Size = [number, number];

export const AC = {
  1: 'AC1 #4015.c902030c',
  2: 'AC2 #4015.0c6109ff',
  3: 'AC3 #4015.a5a14ebc',
  4: 'AC4 #4015.bd89e750',
} as const;
export const TIMEOUT = 7_200_000;
export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const BUILD_WAIT_MINUTES = '60';

export const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');
export const shown = (v: JsonValue | undefined): string => tilde(JSON.stringify(v)?.slice(0, 1500) ?? 'undefined');
export const fmt = (x: number): string => String(Number(x.toPrecision(4)));
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(typeof v === 'object' && v !== null && !Array.isArray(v), `${what} is an object: ${shown(v)}`).toBe(true);
  return v as JsonObject;
}
export function objs(v: JsonValue | undefined, what: string): JsonObject[] {
  expect(Array.isArray(v), `${what} is a list: ${shown(v)}`).toBe(true);
  return (v as JsonValue[]).map((x, i) => obj(x, `${what}[${i}]`));
}
export function none(problems: readonly string[], what: string): void {
  expect(problems, `${what}:\n  ${problems.join('\n  ')}`).toEqual([]);
}
export function failsNaming(problems: readonly string[], names: readonly string[], what: string): void {
  expect(problems.some((p) => names.some((n) => p.startsWith(n))), `${what} fails the check, naming one of ${names.join(', ')}; the check said:\n  ${problems.join('\n  ')}`).toBe(true);
}
export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${tilde(reason)}; this is not a pass`);
}
export function blocked(reason: string): never {
  expect.fail(`BLOCKED: ${tilde(reason)}; this is not a pass`);
}
export const sha256 = (b: Buffer | string): string => createHash('sha256').update(b).digest('hex');

export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-4015-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}
export function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

export const SDF_TOOL = join(REPO, 'packages', 'jobs', 'asset-tools', 'mesh', 'run-sdf.mjs');
export type Field = { bytes: Buffer; sha: string; report: JsonObject; n: V3; lo: V3; hi: V3; values: Float32Array };
export function bakeSdf(glb: Buffer, resolution: number): Field {
  expect(existsSync(SDF_TOOL), `the mesh.sdf@1 job's tool is at ${tilde(SDF_TOOL)}`).toBe(true);
  const input = JSON.stringify({ params: { mesh: sha256(glb), resolution }, inputs: { mesh: glb.toString('base64') } });
  const run = spawnSync(process.execPath, [SDF_TOOL], { cwd: REPO, input: `${input}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  expect(run.status, `the mesh.sdf@1 tool exited 0; stderr: ${tilde((run.stderr ?? '').slice(-2000))}`).toBe(0);
  const answer = obj(JSON.parse(run.stdout) as JsonValue, 'the mesh.sdf@1 answer');
  expect(answer['refused'], `the mesh.sdf@1 tool refused: ${shown(answer)}`).toBeUndefined();
  const outputs = obj(answer['outputs'], 'the mesh.sdf@1 outputs');
  const bytes = Buffer.from(String(outputs['field']), 'base64');
  const report = obj(JSON.parse(Buffer.from(String(outputs['report']), 'base64').toString('utf8')) as JsonValue, 'the mesh.sdf@1 report');
  const triple = (v: JsonValue | undefined, what: string): V3 => {
    expect(Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number'), `${what} is three numbers: ${shown(v)}`).toBe(true);
    return v as V3;
  };
  const n = triple(report['resolution'], 'the report\'s resolution');
  const lo = triple(report['lo'], 'the report\'s lo');
  const hi = triple(report['hi'], 'the report\'s hi');
  expect(bytes.length, `the field holds ${n.join(' × ')} f32 distances`).toBe(n[0] * n[1] * n[2] * 4);
  const values = new Float32Array(n[0] * n[1] * n[2]);
  for (let i = 0; i < values.length; i++) values[i] = bytes.readFloatLE(i * 4);
  return { bytes, sha: sha256(bytes), report, n, lo, hi, values };
}
export const cellOf = (f: Field): number => Math.max(...[0, 1, 2].map((k) => (f.hi[k]! - f.lo[k]!) / f.n[k]!));
export function sampleField(f: Field, p: V3): number {
  const g = [0, 1, 2].map((k) => {
    const c = ((p[k]! - f.lo[k]!) / (f.hi[k]! - f.lo[k]!)) * f.n[k]! - 0.5;
    const i = Math.min(Math.max(Math.floor(c), 0), f.n[k]! - 2);
    return { i, t: Math.min(Math.max(c - i, 0), 1) };
  });
  const at = (x: number, y: number, z: number): number => f.values[x + f.n[0] * (y + f.n[1] * z)]!;
  let sum = 0;
  for (const dx of [0, 1]) for (const dy of [0, 1]) for (const dz of [0, 1]) {
    const w = (dx ? g[0]!.t : 1 - g[0]!.t) * (dy ? g[1]!.t : 1 - g[1]!.t) * (dz ? g[2]!.t : 1 - g[2]!.t);
    sum += w * at(g[0]!.i + dx, g[1]!.i + dy, g[2]!.i + dz);
  }
  return sum;
}

export function glbOf(positions: number[], indices: number[]): Buffer {
  const pos = Buffer.alloc(positions.length * 4); positions.forEach((v, i) => pos.writeFloatLE(v, i * 4));
  const idx = Buffer.alloc(indices.length * 4); indices.forEach((v, i) => idx.writeUInt32LE(v, i * 4));
  const lo = [0, 1, 2].map((k) => Math.min(...positions.filter((_, i) => i % 3 === k)));
  const hi = [0, 1, 2].map((k) => Math.max(...positions.filter((_, i) => i % 3 === k)));
  const json = {
    asset: { version: '2.0', generator: 'acceptance-4015' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'shape' }],
    meshes: [{ name: 'shape', primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }] }],
    buffers: [{ byteLength: pos.length + idx.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: pos.length, target: 34962 }, { buffer: 0, byteOffset: pos.length, byteLength: idx.length, target: 34963 }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: positions.length / 3, type: 'VEC3', min: lo, max: hi },
      { bufferView: 1, componentType: 5125, count: indices.length, type: 'SCALAR' },
    ],
  };
  const pad = (b: Buffer, fill: number): Buffer => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)]);
  const text = pad(Buffer.from(JSON.stringify(json)), 0x20);
  const bin = pad(Buffer.concat([pos, idx]), 0);
  const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + text.length + 8 + bin.length, 8);
  const chunk = (b: Buffer, type: number): Buffer => { const h = Buffer.alloc(8); h.writeUInt32LE(b.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, b]); };
  return Buffer.concat([head, chunk(text, 0x4e4f534a), chunk(bin, 0x004e4942)]);
}

export const READINGS = resolve(process.env['DEEP_4015_READINGS'] ?? join(REPO, 'target', 'acceptance-4015-readings'));
export type Reading = { platform: string; arch: string; node: string; tool_tree: string; hashes: Record<string, string> };
export function toolTree(): string {
  const run = spawnSync('git', ['rev-parse', 'HEAD:packages/jobs/asset-tools'], { cwd: REPO, encoding: 'utf8' });
  const dirty = spawnSync('git', ['status', '--porcelain', '--', 'packages/jobs/asset-tools'], { cwd: REPO, encoding: 'utf8' });
  expect(run.status, `git names the asset tools' tree: ${run.stderr}`).toBe(0);
  expect(dirty.stdout.trim(), 'the asset tools are committed, so a reading names the code that made it').toBe('');
  return run.stdout.trim();
}
export function writeReading(hashes: Record<string, string>): string {
  mkdirSync(READINGS, { recursive: true });
  const reading: Reading = { platform: process.platform, arch: process.arch, node: process.version, tool_tree: toolTree(), hashes };
  const path = join(READINGS, `reading-${process.platform}-${process.arch}.json`);
  writeFileSync(path, `${JSON.stringify(reading, null, 2)}\n`);
  return path;
}
export function readReadings(): Reading[] {
  if (!existsSync(READINGS)) return [];
  return readdirSync(READINGS).filter((f) => /^reading-.*\.json$/.test(f)).map((f) => JSON.parse(readFileSync(join(READINGS, f), 'utf8')) as Reading);
}

const RUSTUP = '/opt/homebrew/opt/rustup/bin';
const TARGET = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
function buildWithTestSeam(): string {
  const args = ['cargo', 'build', '--locked', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu', '--features', 'test-seam'];
  const run = spawnSync(join(REPO, 'scripts', 'lease'), args, {
    cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024,
    env: {
      ...process.env, CARGO_TARGET_DIR: TARGET, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
      DEEP_LEASE_WAIT: process.env['DEEP_LEASE_WAIT'] ?? BUILD_WAIT_MINUTES, ...(existsSync(RUSTUP) ? { PATH: `${RUSTUP}:${process.env['PATH'] ?? ''}` } : {}),
    },
  });
  if (run.status === 0) return '';
  const said = tilde(`${run.error?.message ?? ''}\n${run.stdout ?? ''}\n${run.stderr ?? ''}`).slice(-4000);
  return `${/no grant/i.test(said) ? 'INCONCLUSIVE: the build got no grant' : 'the build failed'}: ${said}`;
}
export function useGpu(): () => string {
  let dir = ''; let error = 'the build did not run';
  beforeAll(() => {
    if (process.platform !== 'darwin') return;
    dir = mkdtempSync(join(tmpdir(), 'deep-4015-bin-'));
    error = buildWithTestSeam();
    if (error === '') copyFileSync(join(TARGET, 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => {
    if (process.platform !== 'darwin') inconclusive(`the frames draw on macOS's Metal device; this is ${process.platform}`);
    expect(error, 'deep-gpu builds with the test seam').toBe('');
    return join(dir, 'deep-gpu');
  };
}

export type Planted = 'sdf_fallback_omits_light';
export type Light = 'withheld' | 'rays';
export function runGpu(bin: string, out: string, light: Light, calls: JsonObject[], planted?: Planted): JsonObject[] {
  const args = light === 'withheld'
    ? ['run', '--withhold', 'ray_query']
    : ['run', '--ray-verdicts', writeJson(out, 'verdicts', { hardware: 'yes', emulated: 'no' })];
  if (planted) args.push('--planted', planted);
  const name = `deep-gpu ${tilde(args.join(' '))}`;
  const run = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls: [{ call: 'adapter' }, ...calls] })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 3_000_000, killSignal: 'SIGKILL' });
  expect(run.status, `${name} exited 0 (${run.signal ?? run.error?.message ?? 'no signal'}); it wrote ${tilde((run.stdout ?? '').slice(0, 1500))} and ${tilde((run.stderr ?? '').slice(-3000))}`).toBe(0);
  const answer = obj(JSON.parse(run.stdout) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} answered the run: ${shown(answer)}`).toBe(true);
  const [adapter, ...replies] = objs(answer['replies'], `${name}: replies`);
  const granted = adapter!['granted'];
  if (light === 'withheld') {
    expect(Array.isArray(granted) && !granted.includes('ray_query'), `${name}: the device was created without ray_query (granted ${shown(granted)})`).toBe(true);
    expect(adapter!['withheld'], `${name}: the adapter reports ray_query withheld`).toContain('ray_query');
  } else if (!Array.isArray(granted) || !granted.includes('ray_query') || adapter!['ray_class'] !== 'hardware') {
    blocked(`this Mac's GPU has no ray-tracing units to draw a rays golden with (granted ${shown(granted)}, ray class ${shown(adapter!['ray_class'])})`);
  }
  expect(replies.length, `${name}: one reply per call`).toBe(calls.length);
  return replies;
}

export function sdfsFor(bin: string, out: string, doc: string): JsonObject {
  const [reply] = runGpu(bin, out, 'withheld', [{ call: 'sdf_inputs', doc }]);
  const meshes = objs(obj(reply, 'sdf_inputs')['meshes'], 'sdf_inputs: meshes');
  expect(meshes.length, 'sdf_inputs names the corner\'s static meshes').toBeGreaterThan(0);
  const sdfs: JsonObject = {};
  for (const m of meshes) {
    const glb = readFileSync(join(out, String(m['glb'])));
    expect(sha256(glb), `sdf_inputs: the mesh ${String(m['item'])} is keyed by its bytes' hash`).toBe(m['mesh']);
    const field = bakeSdf(glb, 32);
    const path = join(out, `${field.sha}.sdf`);
    writeFileSync(path, field.bytes);
    sdfs[String(m['mesh'])] = path;
  }
  return sdfs;
}

export function drawnFrames(reply: JsonObject, what: string): JsonObject[] {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  expect(reply['code'], `${what} was drawn, not refused: ${shown(reply)}`).toBeUndefined();
  return objs(reply['frames'], `${what}: frames`);
}
export const lightOf = (reply: JsonObject, what: string): JsonValue | undefined => obj(reply['receipt'], `${what}: the receipt`)['light'];
export function lastAt(frames: readonly JsonObject[], n: number, what: string): JsonObject {
  const f = frames.filter((x) => x['frame'] === n).at(-1);
  expect(f, `${what}: frame ${n} is in the reply`).toBeDefined();
  return f!;
}
export function pixelHash(frame: JsonObject, what: string): string {
  expect(frame['pixel_hash'], `${what}: the pixel hash`).toMatch(/^[0-9a-f]{64}$/);
  return String(frame['pixel_hash']);
}
export type Linear = (x: number, y: number) => V3;
export function linearOf(out: string, frame: JsonObject, size: Size, what: string): Linear {
  expect(frame['linear'], `${what}: the linear target is written, named by a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  const file = readFileSync(join(out, `${String(frame['linear'])}.f32`));
  expect(sha256(file), `${what}: the linear target's file hashes to its name`).toBe(frame['linear']);
  expect(file.length, `${what}: the linear target holds ${size[0]} × ${size[1]} RGBA f32 pixels`).toBe(size[0] * size[1] * 16);
  return (x, y) => { const i = (y * size[0] + x) * 16; return [file.readFloatLE(i), file.readFloatLE(i + 4), file.readFloatLE(i + 8)]; };
}
export const luminance = (c: V3): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

const STATUS: JsonObject = {
  pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464',
};
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
export function look(): JsonObject {
  return {
    id: 'look-4015', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #4015 acceptance look: no tone map, no bloom, an exposure of scale 1.',
    palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3' }, roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone' }, themes: { light: {}, dark: {} },
    fonts: {
      body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
      mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    },
    tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
    status: STATUS, status_treatment: { core_min_px: 4, glyph: GLYPHS }, min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
    samples: { live: 1, export: 4, at_rest: 'none' }, filter: 'box', filter_px: 1, vary: ['pixel'], sequence: 'r2', motion_blur: 'none',
  };
}
