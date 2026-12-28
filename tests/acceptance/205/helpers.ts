import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, loadavg, tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';

export type JsonValue = string | number | boolean | null | JsonValue[] | { [k: string]: JsonValue };
export type JsonObject = { [k: string]: JsonValue };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const TIMEOUT = 3_600_000;
export const FX_DIR = join(REPO, 'packs', 'fx-1.0.0');
export const FX_ID = 'deepbuild/fx';

export const AC = {
  1: 'AC1 #205.758764b1', 2: 'AC2 #205.10d896d7', 3: 'AC3 #205.9307bbfd', 4: 'AC4 #205.5b63f4f6', 5: 'AC5 #205.41775433',
  6: 'AC6 #205.1eb3cb5d', 7: 'AC7 #205.7f6f1e60', 8: 'AC8 #205.20909fc1', 9: 'AC9 #205.addd3dca', 10: 'AC10 #205.80831c82',
  11: 'AC11 #205.abe3ef0f', 12: 'AC12 #205.3a9f06d5', 13: 'AC13 #205.254bd3bc', 14: 'AC14 #205.0508b9c8', 15: 'AC15 #205.108cbb24',
  16: 'AC16 #205.d93ee581', 17: 'AC17 #205.59cbf1c2',
} as const;
export const criterion = (n: keyof typeof AC): string => AC[n].split(' ')[1]!;

export type Planted =
  | 'drops_clamp' | 'source_to_naga' | 'loop_left_to_wgpu' | 'function_declared_exact' | 'no_divergence_rule'
  | 'reestimates_published' | 'select_arms_swapped' | 'glsl_mod_as_rem' | 'while_as_64_trips' | 'precedence_from_parse';

export const shown = (v: JsonValue | undefined, most = 1500): string => JSON.stringify(v)?.slice(0, most) ?? 'undefined';
export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const objOr = (v: JsonValue | undefined): JsonObject => (isObject(v) ? v : {});
export const listOf = (v: JsonValue | undefined): JsonObject[] => (Array.isArray(v) ? v.filter(isObject) : []);
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
export const clone = <T extends JsonValue>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
export const SHA = /^[0-9a-f]{64}$/;

export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function requireGpu(): void {
  if (process.platform !== 'darwin') inconclusive(`the GPU layer draws on macOS's Metal device, the reference platform; this is ${process.platform}`);
}

const PINNED = join(homedir(), '.rustup', 'toolchains', '1.99.1-aarch64-apple-darwin', 'bin');
const cargoEnv = (): NodeJS.ProcessEnv => ({
  ...process.env, ...(existsSync(PINNED) ? { PATH: `${PINNED}${delimiter}${process.env['PATH'] ?? ''}` } : {}),
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
});
const BUILDS = {
  'deep-gpu': ['build', '--locked', '--bin', 'deep-gpu'],
  'deep-show': ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full'],
} as const;
export type Bin = keyof typeof BUILDS;
function cargo(args: readonly string[]): string {
  const r = spawnSync('cargo', [...args], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: cargoEnv() });
  if (r.error) return `cargo could not run: ${r.error.message}`;
  if (r.status !== 0) return `cargo ${args.join(' ')} failed:\n${(r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download/.test(l)).join('\n').slice(-4000)}`;
  return '';
}
export function useBin(name: Bin): () => string {
  let dir = '';
  let error = 'the build did not run';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-205-bin-'));
    error = cargo(BUILDS[name]);
    if (error === '') copyFileSync(join(process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target'), 'debug', name), join(dir, name));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(error, `the binary builds: cargo ${BUILDS[name].join(' ')}`).toBe('');
    return join(dir, name);
  };
}
export function useDir(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-205-')); made.push(d); return d; };
}

function answerOf(name: string, r: ReturnType<typeof spawnSync>, calls: number): JsonObject[] {
  const stdout = String(r.stdout ?? '');
  const timedOut = r.error !== undefined && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  expect(timedOut, `${name} finished within its timeout`).toBe(false);
  expect(r.error?.message ?? '', `${name} ran`).toBe('');
  expect(r.status, `${name} exits 0 (${String(r.signal ?? 'no signal')}); stdout: ${stdout.slice(0, 1500)}; stderr: ${String(r.stderr ?? '').slice(-2500)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${name}: one answer line`).toBe(1);
  const answer = JSON.parse(lines[0]!) as JsonValue;
  expect(isObject(answer) && answer['ok'] === true, `${name} takes the scenario: ${shown(answer, 3000)}`).toBe(true);
  const replies = listOf((answer as JsonObject)['replies']);
  expect(replies.length, `${name}: one reply per call`).toBe(calls);
  return replies;
}
export function runGpu(bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 * 1024, timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL' });
  return answerOf(`deep-gpu ${args.join(' ')}`, r, calls.length);
}
export function runShow(bin: string, scenario: JsonObject, planted?: Planted): JsonObject[] {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL' });
  return answerOf(`deep-show ${args.join(' ')}`, r, Array.isArray(scenario['calls']) ? scenario['calls'].length : 0);
}
export function answered(reply: JsonObject | undefined, what: string): JsonObject {
  expect(reply, `${what}: a reply`).toBeDefined();
  if (reply!['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  expect(reply!['code'], `${what} is answered, not refused: ${shown(reply)}`).toBeUndefined();
  return reply!;
}

export function writeText(dir: string, name: string, text: string | Uint8Array): string {
  const p = join(dir, name);
  writeFileSync(p, text);
  return p;
}
export const writeJson = (dir: string, name: string, value: JsonValue): string => writeText(dir, name, JSON.stringify(value, null, 2));
export interface Asset { sha: string; path: string }
export function writeAsset(dir: string, bytes: Uint8Array | string, ext: string): Asset {
  const sha = sha256(bytes);
  return { sha, path: writeText(dir, `${sha}.${ext}`, bytes) };
}
export const assetsOf = (...assets: Asset[]): JsonObject => Object.fromEntries(assets.map((a) => [a.sha, a.path]));
export function named(out: string, hash: JsonValue | undefined, ext: string, what: string): Buffer {
  expect(typeof hash === 'string' && SHA.test(hash), `${what} is named by a SHA-256: ${shown(hash)}`).toBe(true);
  const path = join(out, `${hash as string}.${ext}`);
  expect(existsSync(path), `${what}: ${hash as string}.${ext} is written under out`).toBe(true);
  const bytes = readFileSync(path);
  expect(sha256(bytes), `${what}: its file hashes to its name`).toBe(hash);
  return bytes;
}
export interface Floats { width: number; height: number; data: Float32Array }
export function floatsOf(out: string, hash: JsonValue | undefined, size: readonly [number, number], what: string): Floats {
  const bytes = named(out, hash, 'f32', what);
  expect(bytes.length, `${what}: ${size[0]} × ${size[1]} RGBA f32 pixels`).toBe(size[0] * size[1] * 16);
  const data = new Float32Array(bytes.length / 4);
  for (let i = 0; i < data.length; i++) data[i] = bytes.readFloatLE(i * 4);
  return { width: size[0], height: size[1], data };
}
export const channel = (im: Floats, x: number, y: number, c: number): number => im.data[(y * im.width + x) * 4 + c]!;

const CRC = ((): Uint32Array => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (const x of b) c = CRC[(c ^ x) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Uint8Array): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), Buffer.from(data)]);
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
export function encodePng(w: number, h: number, rgba: Uint8Array): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) Buffer.from(rgba.subarray(y * w * 4, (y + 1) * w * 4)).copy(raw, y * (w * 4 + 1) + 1);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', new Uint8Array(0))]);
}
export function pngAsset(dir: string, w: number, h: number, pixel: (x: number, y: number) => readonly [number, number, number, number]): Asset {
  const rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rgba.set(pixel(x, y), (y * w + x) * 4);
  return writeAsset(dir, encodePng(w, h, rgba), 'png');
}

export const issuesOf = (reply: JsonObject | undefined): JsonObject[] => listOf(reply?.['issues']);
export const errorsOf = (reply: JsonObject | undefined, code?: string): JsonObject[] =>
  issuesOf(reply).filter((i) => (i['severity'] === undefined || i['severity'] === 'error') && (code === undefined || i['code'] === code));
export const said = (issue: JsonObject, ...words: string[]): boolean => words.every((w) => JSON.stringify(issue).includes(w));
export interface Canonical { hash: string; steps: JsonObject[]; outputs: JsonObject }
export function canonicalOf(reply: JsonObject | undefined, what: string): Canonical {
  const c = objOr(reply?.['canonical']);
  expect(typeof c['hash'] === 'string' && /^[0-9a-f]{32,}$/.test(c['hash']), `${what}: canonical.hash, hex: ${shown(reply?.['canonical'] ?? reply, 600)}`).toBe(true);
  expect(Array.isArray(c['steps']) && c['steps'].length > 0, `${what}: canonical.steps, the steps in canonical order`).toBe(true);
  return { hash: c['hash'] as string, steps: listOf(c['steps']), outputs: objOr(c['outputs']) };
}
export function stepsNamed(v: JsonValue | undefined, op: string): JsonObject[] {
  if (Array.isArray(v)) return v.flatMap((x) => stepsNamed(x, op));
  if (!isObject(v)) return [];
  return [...(v['op'] === op ? [v] : []), ...Object.values(v).flatMap((x) => stepsNamed(x, op))];
}
export const keyOf = (reply: JsonObject | undefined): string => (typeof reply?.['key'] === 'string' ? reply['key'] : '');
export const linesOf = (c: Canonical, op: string): number[] => c.steps.filter((s) => s['op'] === op).map((s) => s['line']).filter((l): l is number => typeof l === 'number');
export const stepLine = (s: JsonObject | undefined): string => (s ? `${String(s['op'])}${typeof s['line'] === 'number' ? ` at line ${s['line']}` : ''}` : 'no step');
export function firstDifference(a: Canonical, b: Canonical): number {
  const strip = (s: JsonObject): string => JSON.stringify({ op: s['op'], args: s['args'] });
  const n = Math.max(a.steps.length, b.steps.length);
  for (let k = 0; k < n; k++) if (a.steps[k] === undefined || b.steps[k] === undefined || strip(a.steps[k]!) !== strip(b.steps[k]!)) return k;
  return -1;
}
export function graphOf(c: Canonical, op: JsonObject): JsonObject {
  const ref = (v: JsonValue): JsonValue => {
    if (typeof v === 'string' && /^@\d+(\.|$)/.test(v)) return `s${v.slice(1)}`;
    if (Array.isArray(v)) return v.map(ref);
    if (isObject(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, ref(x)]));
    return v;
  };
  const steps: JsonObject = {};
  c.steps.forEach((s, k) => {
    const step: JsonObject = { op: s['op'] as string, args: ref(objOr(s['args'])) };
    if (s['when'] !== undefined) step['when'] = ref(s['when']);
    steps[`s${k}`] = step;
  });
  const graph = clone(op);
  delete graph['source'];
  graph['steps'] = steps;
  graph['outputs'] = { ...objOr(op['outputs']), ...(ref(c.outputs) as JsonObject) };
  return graph;
}

export const checkCall = (operator: JsonObject, extra: JsonObject = {}): JsonObject => ({ call: 'check_operator', operator, ...extra });
const opBase = (id: string, kind: string, inputs: JsonObject, extra: JsonObject): JsonObject =>
  ({ id, kind, origin: 'composed', about: `The #205 fixture ${id}.`, inputs, ...extra });
export const passOp = (id: string, inputs: JsonObject, body: JsonObject, extra: JsonObject = {}): JsonObject =>
  opBase(id, 'pass', inputs, { ...body, outputs: { color: 'out', blend: 'replace' }, chain: 'effects', order: 'a0', resolution: 'full', cost: { ns_per_px: 50 }, fallback: 'look', ...extra });
export const materialOp = (id: string, inputs: JsonObject, body: JsonObject, extra: JsonObject = {}): JsonObject =>
  opBase(id, 'material', inputs, { ...body, outputs: { base_color: 'base' }, cost: { ns_per_px: 50 }, ...extra });
export const computeOp = (id: string, inputs: JsonObject, body: JsonObject, outputs: JsonObject, extra: JsonObject = {}): JsonObject =>
  opBase(id, 'compute', inputs, { ...body, outputs, elements: 64, workgroup: 64, cost: { ns_per_element: 1000 }, ...extra });
export type Dialect = 'wgsl' | 'glsl';
export const sourceOf = (a: Asset, d: Dialect = 'wgsl'): JsonObject => ({ source: { [d]: a.sha } });
export const sourcePass = (id: string, inputs: JsonObject, a: Asset, d: Dialect = 'wgsl', extra: JsonObject = {}): JsonObject =>
  passOp(id, inputs, sourceOf(a, d), { outputs: { color: { type: 'vec4' }, blend: 'replace' }, ...extra });
export const sourceMaterial = (id: string, inputs: JsonObject, a: Asset, extra: JsonObject = {}): JsonObject =>
  materialOp(id, inputs, sourceOf(a), { outputs: { base_color: { type: 'vec3' } }, ...extra });
export const sourceCompute = (id: string, inputs: JsonObject, a: Asset, outputs: JsonObject, extra: JsonObject = {}): JsonObject =>
  computeOp(id, inputs, sourceOf(a), outputs, extra);
export const param = (name: string, type: string, range: JsonValue, dflt: JsonValue): JsonObject => ({ type, unit: 'ratio', from: { param: name }, range, default: dflt });
export const coreColor: JsonObject = { type: 'texture', from: { texture: { target: { op: 'core', output: 'color' } } } };
export const textureAsset = (a: Asset): JsonObject => ({ type: 'texture', from: { texture: a.sha } });
export const TIME_INPUT: JsonObject = { type: 'f32', unit: 's', from: { time: 't' } };
export const RESOLUTION_INPUT: JsonObject = { type: 'vec2', unit: 'px', from: { view: 'screen_size' } };

export function referenceOf(out: string, reply: JsonObject | undefined, what: string, key: 'gpu' | 'cpu' = 'gpu'): Floats {
  const r = objOr(reply?.['reference']);
  const size = Array.isArray(r['size']) ? r['size'] : [];
  expect(size.length === 2 && size.every((n) => typeof n === 'number'), `${what}: reference.size: ${shown(reply, 600)}`).toBe(true);
  return floatsOf(out, r[key], [size[0] as number, size[1] as number], `${what}: reference.${key}`);
}

export const WRITER = 'agent:sess-alpha';
const STATUS: JsonObject = {
  pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464',
};
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
export const LOOK: JsonObject = {
  id: 'look-205-plain', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #205 acceptance look.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3' },
  roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone' },
  themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
  status: { ...STATUS }, status_treatment: { core_min_px: 4, glyph: { ...GLYPHS } }, min_distance: 0.1,
  attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
};
export type Size = [number, number];
export function sceneDoc(id: string, size: Size, items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  const withIds: JsonObject = {};
  let order = 0;
  for (const [key, item] of Object.entries(items)) withIds[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, layer: 'main', ...item };
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #205 acceptance fixture.`, size, camera: 'cam', transport: { span: '10s' },
    requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'figure' },
    layers: { main: { writer: WRITER, title: 'main', order: 'a0' } }, ...extra, items: withIds,
  };
}
export const ortho = (width: number, pxPerM: number): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'orthographic', position: [0, 0, 20], target: [0, 0, 0], view_width: width / pxPerM, near: 0.1, far: 100 } });
export const DARK_SKY: JsonObject = { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } };
export const box = (size: readonly number[], pos: readonly number[], extra: JsonObject = {}): JsonObject => ({ kind: 'mark.box@1', params: { size: [...size] }, at: { pos: [...pos] }, ...extra });
export const unlit = (rgb: readonly number[], extra: JsonObject = {}): JsonObject => ({ kind: 'material@1', params: { base_color: [...rgb, 1], unlit: true, ...extra } });
export function asItem(op: JsonObject): JsonObject {
  const params = clone(op);
  delete params['id'];
  delete params['kind'];
  return { kind: `gpu.${op['kind'] as string}@1`, name: `Operator ${op['id'] as string}`, params };
}
export const packItem = (kind: 'material' | 'pass' | 'compute', op: string, extra: JsonObject = {}): JsonObject =>
  ({ kind: `gpu.${kind}@1`, name: `Pack graph ${op}`, params: { op, ...extra } });
export const view3dCall = (doc: string, size: Size, extra: JsonObject = {}): JsonObject =>
  ({ call: 'view3d', doc, look: LOOK, size, fps: 30, frames: 1, capture: [0], targets: ['final'], ...extra });
export function frameOf(reply: JsonObject | undefined, what: string): JsonObject {
  const r = answered(reply, what);
  const f = listOf(r['frames']).find((x) => x['frame'] === 0);
  expect(f, `${what}: frame 0 is in the reply: ${shown(r, 800)}`).toBeDefined();
  return f!;
}
export const pipelinesOf = (reply: JsonObject | undefined): string[] =>
  (Array.isArray(reply?.['operator_pipelines']) ? reply['operator_pipelines'] : []).filter((k): k is string => typeof k === 'string');

export const gitEnv = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'GIT_DIR' && k !== 'GIT_WORK_TREE'));
export function lane(code: string, input: JsonValue = null): JsonValue {
  const script = `import * as b from ${JSON.stringify(join(REPO, 'scripts', 'benchmark.mjs'))};\nconst input = JSON.parse(process.argv[1]);\nconst out = await (async () => { ${code} })();\nprocess.stdout.write(JSON.stringify(out ?? null));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', script, JSON.stringify(input)], { cwd: REPO, encoding: 'utf8', timeout: 300_000, maxBuffer: 64 * 1024 * 1024 });
  expect(r.status, `scripts/benchmark.mjs ran: ${(r.stderr ?? '').slice(-2000)}`).toBe(0);
  return JSON.parse(r.stdout) as JsonValue;
}
export type Load = { start: number; end: number };
export const loadNow = (): number => loadavg()[0]!;
export function timingProblem(): string {
  const now = loadNow();
  const v = objOr(lane('return b.judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: b.fingerprint(), loads: input });', Array.from({ length: 5 }, () => ({ start: now, end: now }))));
  return v['status'] === 'PASS' ? '' : String(v['reason'] ?? v['status']);
}
export interface Verdict { name: string; status: string; line: string }
export function judgeAll(limit: number, rows: { name: string; runs: number[] }[], loads: Load[]): Verdict[] {
  const out = lane('const fp = b.fingerprint(); return input.rows.map((r) => b.judgeLimit({ limit: input.limit, runs: r.runs, fingerprint: fp, loads: input.loads }));', { limit, rows, loads });
  return rows.map((r, i) => {
    const v = objOr(Array.isArray(out) ? out[i] : undefined);
    return { name: r.name, status: String(v['status']), line: `${r.name}: ${String(v['status'])} ${r.runs.map((x) => x.toFixed(4)).join(', ')} against ${limit}${v['reason'] ? ` (${String(v['reason'])})` : ''}` };
  });
}
export function settle(what: string, verdicts: Verdict[]): void {
  for (const v of verdicts) console.log(v.line);
  expect(verdicts.filter((v) => v.status === 'FAIL').map((v) => v.line), `FAIL: ${what}`).toEqual([]);
  const open = verdicts.filter((v) => v.status !== 'PASS').map((v) => v.line);
  if (open.length) inconclusive(`${what}: ${open.join('; ')}`);
}

export function evidenceDir(): string {
  const dir = process.env['DEEPBUILD_EVIDENCE_DIR'] ?? join(tmpdir(), 'deep-205-evidence');
  mkdirSync(dir, { recursive: true });
  return dir;
}
