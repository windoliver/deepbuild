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

export const AC = { 1: 'AC1 #1657.3a6cb97c', 2: 'AC2 #1657.51856ca4', 3: 'AC3 #1657.81cae513' } as const;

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
    dir = mkdtempSync(join(tmpdir(), 'deep-1657-bin-'));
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
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-1657-')); made.push(d); return d; };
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
export function writeJson(dir: string, name: string, value: JsonValue): string {
  const p = join(dir, name);
  writeFileSync(p, JSON.stringify(value));
  return p;
}

export const LOOK = JSON.parse(readFileSync(join(REPO, 'crates', 'deep-canvas-marks', 'looks', 'clean.json'), 'utf8')) as JsonObject;
export const WRITER = 'agent:alpha';
export const PASSES = ['c0', 'c1', 'c2'] as const;
export const passName = (item: string): string => `op.${item}`;
const FBM_GRAPH = 'fixture.fbm_elements@1';
const WORKGROUP = 64;

export interface Calibrated { nsPerElement: number; elements: number; passMs: number }
export function calibratedElements(bin: string, out: string): Calibrated {
  const reply = gpuCall(bin, out, { call: 'calibrate' });
  expect(reply['code'], `the calibration run answers: ${show(reply)}`).toBeUndefined();
  const rows = Array.isArray(reply['graphs']) ? reply['graphs'].filter(isObject) : [];
  const row = rows.find((g) => g['name'] === FBM_GRAPH);
  expect(row, `the calibration run times ${FBM_GRAPH}: ${show(rows.map((g) => g['name']))}`).toBeDefined();
  const nsPerElement = row!['measured_ns'];
  expect(typeof nsPerElement === 'number' && nsPerElement > 0, `${FBM_GRAPH}'s measured_ns is a positive ns per element: ${show(row)}`).toBe(true);
  const elements = Math.max(WORKGROUP, Math.round(1e6 / (nsPerElement as number) / WORKGROUP) * WORKGROUP);
  return { nsPerElement: nsPerElement as number, elements, passMs: (elements * (nsPerElement as number)) / 1e6 };
}

function fbmOperator(elements: number, nsPerElement: number): JsonObject {
  return {
    origin: 'composed', about: 'The #1657 fixture: six octaves of fbm per element, written to storage, as the calibration run times it.',
    inputs: {},
    steps: {
      e: { op: 'element@1', args: {} },
      lo: { op: 'and@1', args: { a: 'e', b: 1023 } },
      hi: { op: 'shr@1', args: { a: 'e', b: 10 } },
      xy: { op: 'compose@1', args: { x: 'lo', y: 'hi' } },
      xyf: { op: 'convert@1', args: { x: 'xy', to: 'vec2<f32>' } },
      p: { op: 'mul@1', args: { a: 'xyf', b: 0.0625 } },
      n: { op: 'fbm@1', args: { p: 'p', seed: 3, octaves: 6 } },
      w: { op: 'write@1', args: { buf: 'out', i: 'e', v: 'n' } },
    },
    outputs: { out: { storage: { type: 'f32', count: elements } } },
    elements, workgroup: WORKGROUP, determinism: 'same_machine', cost: { ns_per_element: nsPerElement },
  };
}
function declaredOperator(bin: string, out: string, elements: number, nsPerElement: number): JsonObject {
  const op = fbmOperator(elements, nsPerElement);
  const reply = gpuCall(bin, out, { call: 'check_operator', operator: { id: 'fixture.fbm_1657@1', kind: 'compute', ...op } });
  expect(reply['outcome'], `the fbm operator passes the check: ${show(reply)}`).toBe('accepted');
  const estimate = reply['estimate_ns'];
  expect(typeof estimate, `the check estimates the fbm operator: ${show(reply)}`).toBe('number');
  return { ...op, cost: { ns_per_element: Math.max(nsPerElement, estimate as number) } };
}
export function threePassPayload(bin: string, out: string, c: Calibrated): JsonObject {
  const op = declaredOperator(bin, out, c.elements, c.nsPerElement);
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 2, 7], target: [0, 0, 0], fov: 40 } },
    b0: { kind: 'mark.box@1', params: { size: [1, 1, 1], paint: { fill: { role: 'accent' } } }, at: { pos: [0, 0, 0] } },
  };
  for (const id of PASSES) items[id] = { kind: 'gpu.compute@1', params: op };
  return {
    format: 1, profile: 'scene', title: 'Three calibrated compute passes', description: 'The #1657 fixture: three compute passes of about 1 ms each.',
    size: [256, 256], camera: 'cam', transport: { span: '4s' }, requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'showpiece' },
    items: Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${String(k).padStart(3, '0')}`, ...item }])),
  };
}

export interface PassReading { frame: number; name: string; ms: number }
export function liveFrames(bin: string, out: string, payload: JsonObject, frames: number): { readings: PassReading[]; frames: JsonObject[]; source: string } {
  const doc = writeJson(out, 'doc.json', payload);
  const reply = gpuCall(bin, out, { call: 'live', look: LOOK, fps: 60, frames, report: ['passes'], sessions: [{ session: 's1', writer: WRITER, doc }] });
  expect(reply['code'], `the live call answers: ${show(reply)}`).toBeUndefined();
  const rows = Array.isArray(reply['frames']) ? reply['frames'].filter(isObject) : [];
  const readings: PassReading[] = [];
  for (const f of rows) {
    for (const p of Array.isArray(f['passes']) ? f['passes'].filter(isObject) : []) {
      readings.push({ frame: Number(f['frame']), name: String(p['name']), ms: (Number(p['end_ns']) - Number(p['start_ns'])) / 1e6 });
    }
  }
  return { readings, frames: rows, source: String(rows[0]?.['gpu_source'] ?? 'none') };
}
export function passesOutside(readings: PassReading[], judged: number[], lo: number, hi: number): string[] {
  const problems: string[] = [];
  for (const frame of judged) {
    for (const item of PASSES) {
      const r = readings.filter((x) => x.frame === frame && x.name === passName(item));
      if (r.length !== 1) problems.push(`frame ${frame} has ${r.length} readings of ${passName(item)}`);
      else if (!(r[0]!.ms >= lo && r[0]!.ms <= hi)) problems.push(`frame ${frame} ${passName(item)} reads ${r[0]!.ms.toFixed(4)} ms`);
    }
  }
  return problems;
}

export interface PlantedEnd { run: number; frame: number; pass: string; end: 'at_begin' | 'before_begin' }
export function budgetFrames(bin: string, out: string, payload: JsonObject, ends: PlantedEnd[], planted?: string): JsonObject[] {
  const doc = writeJson(out, 'doc.json', payload);
  const reply = gpuCall(bin, out, {
    call: 'frame_budget', look: LOOK, writer: WRITER, doc, render: { seconds: 0.5, pixels: [256, 256] }, fps: 60, warmup: 10,
    report: ['frames'], stub_pass_ends: ends as unknown as JsonValue,
  }, planted);
  expect(reply['code'], `the frame_budget call answers: ${show(reply)}`).toBeUndefined();
  return Array.isArray(reply['frames']) ? reply['frames'].filter(isObject) : [];
}
export const frameRow = (rows: JsonObject[], run: number, frame: number): JsonObject | undefined => rows.find((r) => r['run'] === run && r['frame'] === frame);
export function plantedFramesNotInconclusive(rows: JsonObject[], ends: PlantedEnd[]): string[] {
  const problems: string[] = [];
  for (const e of ends) {
    const row = frameRow(rows, e.run, e.frame);
    const text = show(row);
    if (!row) problems.push(`run ${e.run} frame ${e.frame} has no row`);
    else if (row['gpu_ms'] !== null || !text.includes('INCONCLUSIVE') || !text.includes(e.pass)) problems.push(`run ${e.run} frame ${e.frame} (${e.pass}'s end ${e.end}) reads ${text}`);
  }
  return problems;
}

const DOC = '01JB1657D0000000000000000001';
const SESSION = 'sess-alpha';
const BOARD: [number, number] = [1280, 800];
export const PATCHES = 12;
const ulid = (n: number): string => `01JB1657P${String(n).padStart(17, '0')}`;
function wash(i: number): JsonObject {
  const id = `w${String(i).padStart(5, '0')}`;
  return { id, kind: 'rect@1', layer: 'alpha-main', name: id, order: `b${String(i).padStart(5, '0')}`, params: { box: [0, 0, BOARD[0], BOARD[1]], paint: { fill: { role: i % 2 ? 'muted' : 'accent' } } }, at: { pos: [0, 0, 0] } };
}
function board(washes: number): JsonObject {
  const items: JsonObject = {};
  for (let i = 0; i < washes; i++) { const w = wash(i); items[String(w['id'])] = w; }
  return { format: 1, profile: 'board', title: 'Washes', description: 'The #1657 board: full-surface rects, every one redrawn each frame.', size: BOARD, layers: { 'alpha-main': { writer: 'agent:thread-alpha', title: 'Alpha', order: 'a1' } }, items };
}
function flips(): JsonObject[] {
  return Array.from({ length: PATCHES }, (_, k) => ({
    patch: ulid(k + 1), doc: DOC, base: k, reason: 'flip',
    ops: [k % 2 === 0
      ? { op: 'create', item: { id: 'flip', kind: 'rect@1', name: 'flip', order: 'z0', params: { box: [0, 0, 8, 8] } } }
      : { op: 'delete', id: 'flip', cascade: false }],
  }));
}
export interface Settled { passMs: (number | null)[]; gpuMs: number[]; calibratedMs: number | null; raw: JsonObject }
export function settle(bin: string, temp: string, washes: number, planted?: string): Settled {
  const scenario: JsonObject = {
    evidence: join(temp, 'evidence'),
    sessions: { [SESSION]: { thread: 'thread-alpha', name: 'Alpha', process: { pid: 4100, start: 1000 } } },
    panels: { main: { rect: [0, 0, BOARD[0], BOARD[1]] } }, docs: { [DOC]: { panel: 'main', document: board(washes) } },
    calls: [{ call: 'settle', session: SESSION, doc: DOC, patches: flips(), calibrate: true }],
    ...(planted ? { planted } : {}),
  };
  const [reply] = runLine(bin, ['run'], scenario, `deep-show run (settle${planted ? `, planted ${planted}` : ''})`);
  expect(reply?.['outcome'], `the patches settle: ${show(reply)}`).toBe('settled');
  const samples = Array.isArray(reply!['samples']) ? reply!['samples'].filter(isObject) : [];
  expect(samples.length, 'one sample per patch').toBe(PATCHES);
  const cal = reply!['calibration'];
  return {
    passMs: samples.map((s) => (typeof s['pass_ms'] === 'number' ? s['pass_ms'] : null)),
    gpuMs: samples.map((s) => Number(s['gpu_ms'])),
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
