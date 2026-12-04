import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const CARGO_ARGS = ['build', '--locked', '--bin', 'deep-gpu'];

export const SIZE = 64;
export const POINTS = SIZE * SIZE;
export const TOLERANCE = 1e-4;
export const WEIGHT_SUM_TOLERANCE = 1e-5;

export const shown = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 1500) ?? 'undefined';
export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function requireGpu(): void {
  if (process.platform !== 'darwin') inconclusive(`the GPU layer runs on macOS's Metal device; this is ${process.platform}`);
}

export function useBin(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-4009-bin-'));
    const r = spawnSync('cargo', CARGO_ARGS, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' } });
    if (r.error) error = `cargo could not run: ${r.error.message}`;
    else if (r.status !== 0) error = `cargo ${CARGO_ARGS.join(' ')} failed:\n${r.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download/.test(l)).join('\n').slice(0, 4000)}`;
    else copyFileSync(join(REPO, 'target', 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  }, 3_600_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => { expect(error, `the binary builds: cargo ${CARGO_ARGS.join(' ')}`).toBe(''); return join(dir, 'deep-gpu'); };
}
export function useOut(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-4009-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export type Planted = 'voronoi_trig_hash';

export interface Entry { name: string; weight: number; fetches: number; public: boolean }
export function opTable(bin: string, out: string): Entry[] {
  const [t] = run(bin, out, [{ call: 'op_table' }]);
  const entries = isObject(t) && Array.isArray(t['entries']) ? (t['entries'] as JsonObject[]) : [];
  expect(entries.length, `op_table lists its entries: ${shown(t)}`).toBeGreaterThan(0);
  return entries.map((e) => ({ name: String(e['name']), weight: Number(e['weight']), fetches: Number(e['fetches']), public: e['public'] !== false }));
}

export function run(bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${args.join(' ')}`;
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  expect(r.error, `${name} ran and finished within its timeout`).toBeUndefined();
  expect(r.status, `${name} exited 0; stdout: ${(r.stdout ?? '').slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${name}: one output line`).toBe(1);
  const answer = JSON.parse(lines[0]!) as JsonObject;
  expect(answer['ok'], `${name} accepted the scenario: ${shown(answer)}`).toBe(true);
  const replies = answer['replies'] as JsonObject[];
  expect(replies.length, `${name}: one reply per call`).toBe(calls.length);
  return replies;
}

export interface Checked { outcome: string; issues: JsonObject[]; pipeline: boolean; gpu: boolean; estimate: number | null; raw: JsonObject }
export function checked(reply: JsonObject, what: string): Checked {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  expect(reply['code'], `${what} was answered, not refused: ${shown(reply)}`).toBeUndefined();
  const reached = isObject(reply['reached']) ? reply['reached'] : {};
  const est = reply['estimate_ns'];
  return {
    outcome: String(reply['outcome']), issues: Array.isArray(reply['issues']) ? (reply['issues'] as JsonObject[]) : [],
    pipeline: reached['pipeline'] === true, gpu: reached['gpu'] === true, estimate: typeof est === 'number' ? est : null, raw: reply,
  };
}
export const errorsWith = (c: Checked, codes: string[]): JsonObject[] => c.issues.filter((i) => i['severity'] === 'error' && codes.includes(String(i['code'])));

export interface Texture { sha: string; path: string }
export function stripedTexture(dir: string): Texture {
  const w = 8;
  const row = (y: number): Buffer => Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, (_, x) => [32 * x, 32 * y, 255 - 16 * (x + y), 255]).flat())]);
  const chunk = (type: string, body: Buffer): Buffer => {
    const head = Buffer.alloc(8); head.writeUInt32BE(body.length, 0); head.write(type, 4, 'latin1');
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'latin1'), body])) >>> 0, 0);
    return Buffer.concat([head, body, crc]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(w, 4); ihdr[8] = 8; ihdr[9] = 6;
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: w }, (_, y) => row(y))))), chunk('IEND', Buffer.alloc(0))]);
  const sha = createHash('sha256').update(png).digest('hex');
  const path = join(dir, `${sha}.png`);
  writeFileSync(path, png);
  return { sha, path };
}

export const f = (op: string, args: JsonObject): JsonObject => ({ op, args });
function seededLane(k: number, lo: number, span: number): Record<string, JsonObject> {
  return {
    [`h${k}`]: f('hash@1', { a: 'ix', b: 'iy', c: k + 1 }),
    [`r${k}`]: f('rand@1', { key: `h${k}` }),
    [`m${k}`]: f('mul@1', { a: `r${k}`, b: span }),
    [`c${k}`]: f('add@1', { a: `m${k}`, b: lo }),
  };
}
export const SEEDED_POINTS: JsonObject = {
  pix: f('pixel@1', {}), ix: f('split@1', { x: 'pix', pick: 'x' }), iy: f('split@1', { x: 'pix', pick: 'y' }),
  ...seededLane(0, -4, 8), ...seededLane(1, -4, 8), ...seededLane(2, -4, 8),
  ...seededLane(3, -1, 2), ...seededLane(4, -1, 2), ...seededLane(5, 0.25, 0.75), ...seededLane(6, -0.2, 1.4),
  p: f('compose@1', { x: 'c0', y: 'c1', z: 'c2' }),
  nr: f('compose@1', { x: 'c3', y: 'c4', z: 'c5' }), n: f('normalize@1', { x: 'nr' }),
};

export const RAMP_STOPS: JsonObject[] = [
  { at: 0.1, color: [0.9, 0.1, 0.05, 1] }, { at: 0.5, color: [0.1, 0.6, 0.2, 1] }, { at: 0.85, color: [0.05, 0.2, 0.95, 1] },
];

export const PROCEDURAL = ['voronoi_3d@1', 'fbm_3d@1', 'ridge_3d@1', 'wave_3d@1', 'brick_3d@1', 'triplanar_sample@1', 'color_ramp@1'];
export const NEW_STEPS = [...PROCEDURAL, 'surface.curvature@1', 'surface.pointiness@1'];

export function pass(id: string, steps: JsonObject, texture: Texture | null = null, cost = 100): JsonObject {
  const inputs: JsonObject = texture ? { tex: { type: 'texture', from: { texture: texture.sha } } } : {};
  return {
    id, kind: 'pass', origin: 'composed', about: `The #4009 fixture ${id}.`, inputs, steps: { ...SEEDED_POINTS, ...steps },
    outputs: { color: 'out' }, chain: 'effects', order: 'a0', resolution: 'full', cost: { ns_per_px: cost }, fallback: 'look',
  };
}
export function material(id: string, steps: JsonObject, texture: Texture | null = null, cost = 1000): JsonObject {
  const inputs: JsonObject = texture ? { tex: { type: 'texture', from: { texture: texture.sha } } } : {};
  return {
    id, kind: 'material', origin: 'composed', about: `The #4009 fixture ${id}.`, inputs,
    steps: { p: f('position@1', { space: 'world' }), n: f('normal@1', { space: 'world' }), px: f('split@1', { x: 'p', pick: 'x' }), ...steps },
    outputs: { base_color: 'base' }, cost: { ns_per_px: cost },
  };
}
const grey = (v: string): JsonObject => ({ base: f('compose@1', { x: v, y: v, z: v }) });
const rgb = (v: string): JsonObject => ({ base: f('split@1', { x: v, pick: 'xyz' }) });
export const MATERIAL_CONTROL: JsonObject = grey('px');
export const MATERIAL_PROBES: Record<string, JsonObject> = {
  'voronoi_3d@1': { v: f('voronoi_3d@1', { p: 'p', seed: 7, feature: 'f1' }), ...grey('v') },
  'fbm_3d@1': { v: f('fbm_3d@1', { p: 'p', seed: 7, octaves: 8 }), ...grey('v') },
  'ridge_3d@1': { v: f('ridge_3d@1', { p: 'p', seed: 7, octaves: 8 }), ...grey('v') },
  'wave_3d@1': { v: f('wave_3d@1', { p: 'p', scale: 1, axis: 'x', profile: 'sine', phase: 0.5 }), ...grey('v') },
  'brick_3d@1': { v: f('brick_3d@1', { p: 'p', seed: 7 }), ...grey('v') },
  'triplanar_sample@1': { v: f('triplanar_sample@1', { tex: 'tex', p: 'p', n: 'n' }), ...rgb('v.color') },
  'color_ramp@1': { v: f('color_ramp@1', { x: 'px', stops: RAMP_STOPS, space: 'linear' }), ...rgb('v') },
  'surface.curvature@1': { v: f('surface.curvature@1', {}), ...grey('v') },
  'surface.pointiness@1': { v: f('surface.pointiness@1', {}), ...grey('v') },
};
export function triplanarCopies(n: number): JsonObject {
  const steps: JsonObject = {};
  for (let i = 0; i < n; i++) steps[`t${i}`] = f('triplanar_sample@1', { tex: 'tex', p: 'p', n: 'n' });
  for (let i = 0; i < n; i++) steps[`s${i}`] = f('split@1', { x: `t${i}.color`, pick: 'xyz' });
  for (let i = 1; i < n; i++) steps[`a${i}`] = f('add@1', { a: i === 1 ? 's0' : `a${i - 1}`, b: `s${i}` });
  return { ...steps, base: f('split@1', { x: n === 1 ? 's0' : `a${n - 1}`, pick: 'xyz' }) };
}
export const checkCall = (op: JsonObject, extra: JsonObject = {}): JsonObject => ({ call: 'check_operator', operator: op, ...extra });
export const assetsOf = (t: Texture): JsonObject => ({ assets: { [t.sha]: t.path } });

export interface Case { name: string; op: string; ops: JsonObject; triplanar?: boolean }
const scalar = (step: JsonObject): JsonObject => ({ v: step, out: f('compose@1', { x: 'v', y: 'c0', z: 'c1', w: 'c2' }) });
const ramp = (space: 'linear' | 'oklab'): JsonObject => ({
  v: f('color_ramp@1', { x: 'c6', stops: RAMP_STOPS, space }),
  vr: f('split@1', { x: 'v', pick: 'x' }), vg: f('split@1', { x: 'v', pick: 'y' }), vb: f('split@1', { x: 'v', pick: 'z' }),
  out: f('compose@1', { x: 'vr', y: 'vg', z: 'vb', w: 'c6' }),
});
export const VORONOI_FEATURES = ['f1', 'f2', 'smooth_f1', 'edge_distance'] as const;
export const VORONOI_CASES: Case[] = VORONOI_FEATURES.map((feature) => ({ name: `voronoi_3d ${feature}`, op: 'voronoi_3d@1', ops: scalar(f('voronoi_3d@1', { p: 'p', seed: 7, feature })) }));
export const TRIPLANAR_CASE: Case = {
  name: 'triplanar_sample', op: 'triplanar_sample@1', triplanar: true,
  ops: {
    v: f('triplanar_sample@1', { tex: 'tex', p: 'p', n: 'n' }),
    cr: f('split@1', { x: 'v.color', pick: 'x' }), cg: f('split@1', { x: 'v.color', pick: 'y' }), cb: f('split@1', { x: 'v.color', pick: 'z' }),
    wx: f('split@1', { x: 'v.weights', pick: 'x' }), wy: f('split@1', { x: 'v.weights', pick: 'y' }), wz: f('split@1', { x: 'v.weights', pick: 'z' }),
    wxy: f('add@1', { a: 'wx', b: 'wy' }), wsum: f('add@1', { a: 'wxy', b: 'wz' }),
    out: f('compose@1', { x: 'cr', y: 'cg', z: 'cb', w: 'wsum' }),
  },
};
export const CASES: Case[] = [
  ...VORONOI_CASES,
  { name: 'fbm_3d', op: 'fbm_3d@1', ops: scalar(f('fbm_3d@1', { p: 'p', seed: 7, octaves: 8 })) },
  { name: 'ridge_3d', op: 'ridge_3d@1', ops: scalar(f('ridge_3d@1', { p: 'p', seed: 7, octaves: 8 })) },
  { name: 'wave_3d', op: 'wave_3d@1', ops: scalar(f('wave_3d@1', { p: 'p', scale: 1, axis: 'x', profile: 'sine', phase: 0.5 })) },
  { name: 'brick_3d', op: 'brick_3d@1', ops: scalar(f('brick_3d@1', { p: 'p', seed: 7 })) },
  TRIPLANAR_CASE,
  { name: 'color_ramp linear', op: 'color_ramp@1', ops: ramp('linear') },
  { name: 'color_ramp oklab', op: 'color_ramp@1', ops: ramp('oklab') },
];

export interface Drawn { c: Case; gpu: Float32Array; cpu: Float32Array }
function readF32(out: string, hash: JsonValue | undefined, what: string): Float32Array {
  expect(typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash), `${what} is written, named by its SHA-256: ${shown(hash)}`).toBe(true);
  const b = readFileSync(join(out, `${hash as string}.f32`));
  expect(b.length, `${what} holds ${POINTS} RGBA f32 pixels`).toBe(POINTS * 16);
  return new Float32Array(b.buffer, b.byteOffset, b.length / 4);
}
export function drawCases(bin: string, out: string, cases: Case[], planted?: Planted): Drawn[] {
  const tex = stripedTexture(out);
  const calls = cases.map((c, i) => checkCall(pass(`case${i}`, c.ops, c.triplanar ? tex : null), { reference: { size: [SIZE, SIZE] }, ...(c.triplanar ? assetsOf(tex) : {}) }));
  return run(bin, out, calls, planted).map((r, i) => {
    const c = cases[i]!;
    const k = checked(r, c.name);
    expect(k.outcome, `${c.name} checks and runs: ${shown(k.raw)}`).toBe('accepted');
    const ref = isObject(k.raw['reference']) ? k.raw['reference'] : {};
    return { c, gpu: readF32(out, ref['gpu'], `${c.name}: the GPU's run`), cpu: readF32(out, ref['cpu'], `${c.name}: the CPU reference`) };
  });
}
export function parityProblems(drawn: Drawn[]): string[] {
  const problems: string[] = [];
  for (const d of drawn) {
    let off = 0; let worst = 0; let at = -1;
    for (let i = 0; i < d.gpu.length; i++) {
      const e = Math.abs(d.gpu[i]! - d.cpu[i]!);
      const bad = !(e <= TOLERANCE);
      if (bad) off++;
      if (bad && (Number.isNaN(e) || e > worst)) { worst = Number.isNaN(e) ? Infinity : e; at = i; }
    }
    if (off) problems.push(`${d.c.name} (${d.c.op}): ${off} of ${d.gpu.length} channel values off the CPU reference by more than ${TOLERANCE}, worst ${worst} at point ${Math.floor(at / 4)} channel ${at % 4}`);
  }
  return problems;
}
export const channel = (a: Float32Array, ch: number): number[] => Array.from({ length: POINTS }, (_, i) => a[i * 4 + ch]!);
