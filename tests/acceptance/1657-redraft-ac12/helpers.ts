import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const PINNED_BIN = join(process.env['HOME'] ?? '', '.rustup', 'toolchains', '1.99.1-aarch64-apple-darwin', 'bin');
const MIB = 1024 * 1024;
export const TIMEOUT = 3_600_000;
const HOOK_TIMEOUT = 300_000;
const RUN_TIMEOUT = 1_800_000;

export const AC = { 1: 'AC1 #1657.3a6cb97c', 2: 'AC2 #1657.51856ca4' } as const;

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const show = (v: unknown, n = 2000): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
export function inconclusive(reason: string): never {
  return expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function blocked(reason: string): never {
  return expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}
export function requireMetal(): void {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') inconclusive(`pass timestamps on Metal need an Apple silicon Mac; this is ${process.platform} ${process.arch}`);
}
export function chip(): string {
  return execFileSync('sysctl', ['-n', 'machdep.cpu.brand_string'], { encoding: 'utf8' }).trim();
}

export type Bin = 'deep-gpu' | 'deep-show';
const BUILDS: Record<Bin, string[]> = {
  'deep-gpu': ['build', '--locked', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu', '--features', 'test-meter'],
  'deep-show': ['build', '--locked', '-p', 'deep-show', '--bin', 'deep-show'],
};
function buildEnv(): NodeJS.ProcessEnv {
  const path = [PINNED_BIN, RUSTUP_BIN].filter((p) => existsSync(p)).join(':');
  return { ...process.env, NO_COLOR: '1', CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', PATH: `${path}:${process.env['PATH'] ?? ''}` };
}
function build(bin: Bin, dir: string): string {
  const r = spawnSync(process.execPath, [join(REPO, 'scripts', 'throttle.mjs'), 'build', '--', 'cargo', ...BUILDS[bin]], { cwd: REPO, env: buildEnv(), encoding: 'utf8', maxBuffer: 64 * MIB });
  if (r.error) return `cargo could not run: ${r.error.message}`;
  if (r.status !== 0) return `cargo ${BUILDS[bin].join(' ')} failed:\n${(r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download/.test(l)).join('\n').slice(-4000)}`;
  copyFileSync(join(TARGET, 'debug', bin), join(dir, bin));
  return '';
}
export function useBin(bin: Bin): () => string {
  let dir = '';
  let error = 'the build did not run';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-1657r-bin-'));
    error = build(bin, dir);
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; }, HOOK_TIMEOUT);
  return () => {
    if (/cargo could not run/.test(error)) blocked(`${error}: this machine lacks the Rust toolchain`);
    expect(error, `${bin} builds: cargo ${BUILDS[bin].join(' ')}`).toBe('');
    return join(dir, bin);
  };
}
export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); }, HOOK_TIMEOUT);
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-1657r-')); made.push(d); return d; };
}

function runLine(bin: string, args: string[], input: JsonObject, what: string): JsonObject[] {
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify(input)}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: RUN_TIMEOUT, killSignal: 'SIGKILL' });
  if (r.error) throw Error(`${what}: ${(r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT' ? 'did not finish within its timeout' : `could not run: ${r.error.message}`}`);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  let answer: JsonValue;
  try { answer = JSON.parse(lines[lines.length - 1] ?? '') as JsonValue; } catch { throw Error(`${what}: wrote no JSON answer (exit ${String(r.status)}, ${r.signal ?? 'no signal'}); stdout: ${(r.stdout ?? '').slice(0, 800)}; stderr: ${(r.stderr ?? '').slice(-1500)}`); }
  expect(isObject(answer) && answer['ok'], `${what} takes the input: ${show(answer)}; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(true);
  const replies = isObject(answer) && Array.isArray(answer['replies']) ? answer['replies'].filter(isObject) : [];
  for (const reply of replies) {
    if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  }
  return replies;
}
export function gpuCall(bin: string, out: string, call: JsonObject, planted?: string): JsonObject {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const [reply] = runLine(bin, args, { out, calls: [call] }, `deep-gpu ${args.join(' ')} (${String(call['call'])})`);
  expect(reply, `deep-gpu answers the ${String(call['call'])} call`).toBeDefined();
  return reply!;
}

const LOOK = JSON.parse(readFileSync(join(REPO, 'crates', 'deep-canvas-marks', 'looks', 'clean.json'), 'utf8')) as JsonObject;
const WRITER = 'agent:alpha';
export const PASSES = ['c0', 'c1', 'c2'] as const;
export const passName = (item: string): string => `op.${item}`;
const FBM_GRAPH = 'fixture.fbm_elements@1';
const WORKGROUP = 64;
const MAX_ELEMENTS = 1_048_576;
const MAX_TRIPS = 64;
const PASS_NS = 1e6;

export interface Sized { nsPerElement: number; trips: number; elements: number; passMs: number }
export function sizedByCalibration(bin: string, out: string): Sized {
  const reply = gpuCall(bin, out, { call: 'calibrate' });
  expect(reply['code'], `the calibration run answers: ${show(reply)}`).toBeUndefined();
  const rows = Array.isArray(reply['graphs']) ? reply['graphs'].filter(isObject) : [];
  const row = rows.find((g) => g['name'] === FBM_GRAPH);
  expect(row, `the calibration run times ${FBM_GRAPH}: ${show(rows.map((g) => g['name']))}`).toBeDefined();
  const ns = row!['measured_ns'];
  expect(typeof ns === 'number' && ns > 0, `${FBM_GRAPH}'s measured_ns is a positive ns per element: ${show(row)}`).toBe(true);
  const nsPerElement = ns as number;
  const trips = Math.min(MAX_TRIPS, Math.max(1, Math.ceil(PASS_NS / (MAX_ELEMENTS * nsPerElement))));
  const elements = Math.min(MAX_ELEMENTS, Math.max(WORKGROUP, Math.round(PASS_NS / (trips * nsPerElement) / WORKGROUP) * WORKGROUP));
  return { nsPerElement, trips, elements, passMs: (elements * trips * nsPerElement) / 1e6 };
}

function fbmRepeatOperator(s: Sized): JsonObject {
  return {
    origin: 'composed', about: 'The #1657 fixture: the calibration run\'s six octaves of fbm per element, taken trips times at shifted points and summed, written to storage.',
    inputs: {},
    steps: {
      e: { op: 'element@1', args: {} },
      lo: { op: 'and@1', args: { a: 'e', b: 1023 } },
      hi: { op: 'shr@1', args: { a: 'e', b: 10 } },
      xy: { op: 'compose@1', args: { x: 'lo', y: 'hi' } },
      xyf: { op: 'convert@1', args: { x: 'xy', to: 'vec2<f32>' } },
      p: { op: 'mul@1', args: { a: 'xyf', b: 0.0625 } },
      r: {
        op: 'repeat@1',
        args: {
          count: s.trips, index: 'j', accumulate: { acc: 0 },
          body: {
            jf: { op: 'convert@1', args: { x: 'j', to: 'f32' } },
            q: { op: 'add@1', args: { a: 'p', b: 'jf' } },
            n: { op: 'fbm@1', args: { p: 'q', seed: 3, octaves: 6 } },
            acc: { op: 'add@1', args: { a: 'acc', b: 'n' } },
          },
        },
      },
      w: { op: 'write@1', args: { buf: 'out', i: 'e', v: 'r.acc' } },
    },
    outputs: { out: { storage: { type: 'f32', count: s.elements } } },
    elements: s.elements, workgroup: WORKGROUP, determinism: 'same_machine', cost: { ns_per_element: s.trips * s.nsPerElement },
  };
}
function checkedOperator(bin: string, out: string, s: Sized): JsonObject {
  const op = fbmRepeatOperator(s);
  const reply = gpuCall(bin, out, { call: 'check_operator', operator: { id: 'fixture.fbm_1657@1', kind: 'compute', ...op } });
  expect(reply['outcome'], `the operator of ${s.elements} elements and ${s.trips} fbm trips an element passes the check: ${show(reply)}`).toBe('accepted');
  const estimate = reply['estimate_ns'];
  expect(typeof estimate, `the check estimates the operator: ${show(reply)}`).toBe('number');
  return { ...op, cost: { ns_per_element: Math.max(s.trips * s.nsPerElement, estimate as number) } };
}
export function threePassDoc(bin: string, out: string, s: Sized): string {
  const op = checkedOperator(bin, out, s);
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 2, 7], target: [0, 0, 0], fov: 40 } },
    b0: { kind: 'mark.box@1', params: { size: [1, 1, 1], paint: { fill: { role: 'accent' } } }, at: { pos: [0, 0, 0] } },
  };
  for (const id of PASSES) items[id] = { kind: 'gpu.compute@1', params: op };
  const doc = {
    format: 1, profile: 'scene', title: 'Three calibrated compute passes', description: 'The #1657 fixture: three compute passes of about 1 ms each.',
    size: [256, 256], camera: 'cam', transport: { span: '4s' }, requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'showpiece' },
    channels: { slide: { target: 'items/b0/at/pos/0', type: 'f32', keys: { k0: { t: '0s', value: -2, interp: 'linear' }, k1: { t: '4s', value: 2, interp: 'linear' } } } },
    items: Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${String(k).padStart(3, '0')}`, ...item }])),
  };
  const path = join(out, 'doc.json');
  writeFileSync(path, JSON.stringify(doc));
  return path;
}

export interface PassReading { frame: number; name: string; startNs: number; endNs: number | null; ms: number | null }
export interface Live { readings: PassReading[]; source: string }
export function liveFrames(bin: string, out: string, doc: string, frames: number, planted?: string): Live {
  const reply = gpuCall(bin, out, { call: 'live', look: LOOK, fps: 60, frames, report: ['passes'], sessions: [{ session: 's1', writer: WRITER, doc }] }, planted);
  expect(reply['code'], `the live call answers: ${show(reply)}`).toBeUndefined();
  const rows = Array.isArray(reply['frames']) ? reply['frames'].filter(isObject) : [];
  const readings: PassReading[] = [];
  for (const f of rows) {
    for (const p of Array.isArray(f['passes']) ? f['passes'].filter(isObject) : []) {
      const startNs = Number(p['start_ns']);
      const endNs = typeof p['end_ns'] === 'number' ? p['end_ns'] : null;
      readings.push({ frame: Number(f['frame']), name: String(p['name']), startNs, endNs, ms: endNs === null ? null : (endNs - startNs) / 1e6 });
    }
  }
  return { readings, source: String(rows[0]?.['gpu_source'] ?? 'none') };
}
export const judgedFrames = (opening: number, judged: number): number[] => Array.from({ length: judged }, (_, k) => opening + 1 + k);
export function passesOutside(readings: PassReading[], judged: number[], lo: number, hi: number): string[] {
  const problems: string[] = [];
  for (const frame of judged) {
    for (const item of PASSES) {
      const r = readings.filter((x) => x.frame === frame && x.name === passName(item));
      if (r.length !== 1) problems.push(`frame ${frame} has ${r.length} readings of ${passName(item)}`);
      else if (r[0]!.ms === null || !(r[0]!.ms >= lo && r[0]!.ms <= hi)) problems.push(`frame ${frame} ${passName(item)} reads ${r[0]!.ms === null ? 'no end' : `${r[0]!.ms.toFixed(4)} ms`}`);
    }
  }
  return problems;
}
export function zeroOrStaleEnds(readings: PassReading[], judged: number[]): string[] {
  const found: string[] = [];
  for (const frame of judged) {
    for (const item of PASSES) {
      const r = readings.filter((x) => x.frame === frame && x.name === passName(item));
      if (r.length === 0) found.push(`frame ${frame} ${passName(item)} missing`);
      for (const x of r) if (x.ms === null || x.ms <= 0) found.push(`frame ${frame} ${passName(item)} ends ${x.endNs === null ? 'nowhere' : `${x.endNs} ns against its begin ${x.startNs} ns`}`);
    }
  }
  return found;
}
export const shownReadings = (readings: PassReading[], judged: number[]): string[] =>
  readings.filter((r) => judged.includes(r.frame)).map((r) => `${r.frame}:${r.name}:${r.ms === null ? 'none' : r.ms.toFixed(3)}`);

const DOC = '01JB1657R0000000000000000001';
const SESSION = 'sess-alpha';
const LAYER = 'alpha-main';
const BOARD: [number, number] = [1280, 800];
export const PATCHES = 12;
const ulid = (n: number): string => `01JB1657Q${String(n).padStart(17, '0')}`;
function rect(id: string, order: string, box: number[], role: string): JsonObject {
  return { id, kind: 'rect@1', layer: LAYER, name: id, order, params: { box, paint: { fill: { role } } }, at: { pos: [0, 0, 0] } };
}
function washBoard(washes: number): JsonObject {
  const items: JsonObject = {};
  for (let i = 0; i < washes; i++) {
    const id = `w${String(i).padStart(5, '0')}`;
    items[id] = rect(id, `b${String(i).padStart(5, '0')}`, [0, 0, BOARD[0], BOARD[1]], i % 2 ? 'muted' : 'accent');
  }
  return { format: 1, profile: 'board', title: 'Washes', description: 'The #1657 board: full-surface rects in one layer, every one redrawn each frame.', size: BOARD, layers: { [LAYER]: { writer: 'agent:thread-alpha', title: 'Alpha', order: 'a1' } }, items };
}
function layerCountFlips(): JsonObject[] {
  return Array.from({ length: PATCHES }, (_, k) => ({
    patch: ulid(k + 1), doc: DOC, base: k, reason: 'flip',
    ops: [k % 2 === 0 ? { op: 'create', item: rect('flip', 'z0', [0, 0, 8, 8], 'accent') } : { op: 'delete', id: 'flip', cascade: false }],
  }));
}
export interface Settled { washes: number; passMs: (number | null)[]; uploaded: number[]; marks: JsonValue[]; calibratedMs: number | null; raw: JsonObject }
export function settleWashes(bin: string, temp: string, washes: number, planted?: string): Settled {
  const scenario: JsonObject = {
    evidence: join(temp, 'evidence'),
    sessions: { [SESSION]: { thread: 'thread-alpha', name: 'Alpha', process: { pid: 4100, start: 1000 } } },
    panels: { main: { rect: [0, 0, BOARD[0], BOARD[1]] } }, docs: { [DOC]: { panel: 'main', document: washBoard(washes) } },
    calls: [{ call: 'settle', session: SESSION, doc: DOC, patches: layerCountFlips(), calibrate: true }],
    ...(planted ? { planted } : {}),
  };
  const [reply] = runLine(bin, ['run'], scenario, `deep-show run (settle of ${washes} washes${planted ? `, planted ${planted}` : ''})`);
  expect(reply?.['outcome'], `the patches settle: ${show(reply)}`).toBe('settled');
  const samples = Array.isArray(reply!['samples']) ? reply!['samples'].filter(isObject) : [];
  expect(samples.length, 'one sample per patch').toBe(PATCHES);
  const cal = reply!['calibration'];
  return {
    washes,
    passMs: samples.map((s) => (typeof s['pass_ms'] === 'number' ? s['pass_ms'] : null)),
    uploaded: samples.map((s) => Number(s['uploaded_bytes'])),
    marks: samples.map((s) => s['marks'] ?? null),
    calibratedMs: isObject(cal) && typeof cal['pass_ms'] === 'number' ? cal['pass_ms'] : null,
    raw: reply!,
  };
}
export function passTimesOffCalibration(s: Settled, bound: number): string[] {
  if (s.calibratedMs === null) return [`the settle reply carries no calibration reading: ${show(s.raw['calibration'] ?? null)}`];
  return s.passMs.flatMap((ms, k) => (ms === null || Math.abs(ms - s.calibratedMs!) > bound * s.calibratedMs!
    ? [`patch ${k + 1}: deep_show's pass time ${ms === null ? 'is missing' : `${ms.toFixed(4)} ms`} against the calibration code's ${s.calibratedMs!.toFixed(4)} ms`]
    : []));
}
