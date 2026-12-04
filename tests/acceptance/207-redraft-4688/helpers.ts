import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { cpus, homedir, loadavg, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const ID = '#207.8482c39f';
const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = resolve(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const MIB = 1024 * 1024;

export const FLICKS = 705_600_000;
export const STEP = FLICKS / 60;
export const FRAME_NS = 1e9 / 60;
export const BRIDGE_P99_NS = 2e6;
export const RUN_MS = 500;
export const RUNS = 5;
export const PLUGIN = 'gear';
export const DOC = (n: number): string => `01JB207D${String(n).padStart(18, '0')}`;

export const CORES = cpus().length;
export const PLANTED_LOAD = CORES * 3 + 1;
const realLoad = loadavg;
let pinned = false;
export function pinLoad(): void {
  if (pinned) return;
  const os = createRequire(import.meta.url)('node:os') as { loadavg: () => number[] };
  os.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
  syncBuiltinESMExports();
  pinned = true;
}
afterAll(() => {
  if (!pinned) return;
  const os = createRequire(import.meta.url)('node:os') as { loadavg: () => number[] };
  os.loadavg = realLoad;
  syncBuiltinESMExports();
  pinned = false;
});

export interface Load { start: number; end: number }
export interface Verdict { status: string; reason?: string; runs?: number[] }
interface Reference { name: string; model: string; chip: string; memoryBytes: number }
export interface Bench {
  judgeLimit: (o: { limit: number; runs: number[]; fingerprint: JsonObject; loads: Load[]; idle: (number | null)[] }) => Verdict;
  fingerprint: () => JsonObject;
  references: Reference[];
  idleMark: () => unknown;
  idleSince: (mark: unknown) => number | null;
}
export async function bench(): Promise<Bench> {
  pinLoad();
  const file = join(REPO, 'scripts', 'benchmark.mjs');
  return (await import(file)) as Bench;
}

export function unfit(b: Bench, fp: JsonObject): string {
  const problems: string[] = [];
  if (!b.references.some((r) => r.model === fp['model'] && r.chip === fp['chip'] && r.memoryBytes === fp['memoryBytes'])) {
    problems.push(`model ${show(fp['model'])}, chip ${show(fp['chip'])}, memory ${show(fp['memoryBytes'])}: none of ${b.references.map((r) => r.name).join(', ')}`);
  }
  if (fp['power'] !== 'ac') problems.push(`power ${show(fp['power'])}, not mains`);
  if (fp['lowPowerMode'] !== false) problems.push(`Low Power Mode ${show(fp['lowPowerMode'])}`);
  if (fp['thermalState'] !== 'nominal') problems.push(`thermal state ${show(fp['thermalState'])}`);
  if (!fp['macosBuild']) problems.push('no macOS build');
  return problems.join('; ');
}

const swaps: [string, string][] = [[REPO, '<checkout>'], [`/private${tmpdir()}`, '<tmp>'], [tmpdir(), '<tmp>'], [homedir(), '~']];
export function redact(text: string): string {
  let out = text;
  for (const [from, to] of swaps) if (from) out = out.split(from).join(to);
  return out;
}
export const show = (v: unknown, limit = 1200): string => redact(JSON.stringify(v)?.slice(0, limit) ?? 'undefined');
export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${show(v, 600)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${show(v, 600)}`).toBe(true);
  return v as JsonValue[];
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 20).join('\n  ')}`).toEqual([]);
}
export const hex = (bytes: number[]): string => bytes.map((b) => b.toString(16).padStart(2, '0')).join('');

export type Midi = { port: number; status: number; data1: number; data2: number };
export const note = (k: number): Midi => ({ port: k % 3, status: k % 2 ? 0x80 : 0x90, data1: 36 + (k % 48), data2: 1 + (k % 126) });
export const midiHex = (m: Midi): string => hex([m.port, m.status, m.data1, m.data2]);

const CARGO_ENV: NodeJS.ProcessEnv = {
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_RELEASE_DEBUG: process.env['CARGO_PROFILE_RELEASE_DEBUG'] ?? '0',
};
const BUILD = ['build', '--locked', '--release', '--bin', 'deep-show', '--bin', 'deep-input'];
export interface Bins { show: string; input: string }
let bins: Bins | null = null;
let buildError = '';
let binsDir = '';
export function prebuild(): void {
  beforeAll(() => {
    const run = spawnSync('cargo', BUILD, {
      cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...CARGO_ENV },
      // deadline: a release build of deep-show and deep-input from a cold target stays under 14 minutes, inside the lane's 20-minute cap
      timeout: 840_000, killSignal: 'SIGKILL',
    });
    if (run.error) { buildError = `cargo could not run: ${run.error.message}`; return; }
    if (run.status !== 0) { buildError = redact(`cargo ${BUILD.join(' ')} failed:\n${(run.stderr ?? '').slice(-4000)}`); return; }
    binsDir = mkdtempSync(join(tmpdir(), 'deep-207-bins-'));
    const showBin = join(binsDir, 'deep-show');
    const inputBin = join(binsDir, 'deep-input');
    copyFileSync(join(TARGET, 'release', 'deep-show'), showBin);
    copyFileSync(join(TARGET, 'release', 'deep-input'), inputBin);
    bins = { show: showBin, input: inputBin };
  // deadline: the release build above, plus copying its two binaries out of target/
  }, 900_000);
  afterAll(() => { if (binsDir) rmSync(binsDir, { recursive: true, force: true }); binsDir = ''; bins = null; });
}
export function binsOf(): Bins {
  if (/cargo could not run/.test(buildError)) throw Error(`BLOCKED: ${buildError}: this machine lacks the Rust toolchain; this is not a pass`);
  expect(buildError, `cargo ${BUILD.join(' ')} builds on this host`).toBe('');
  expect(bins, 'the release binaries were copied out of target/').not.toBeNull();
  return bins!;
}

export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-207-')); made.push(d); return d; };
}

const SESSION = 'sess-207';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-207', name: 'Test agent: device budgets', process: { pid: 4100, start: 1_000 } } };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 4100, ppid: 3001, start: 1_000 },
];
const WINDOW: [number, number] = [1512, 982];
const DISPLAY: JsonObject = { uuid: '37D8832A-2D66-02CA-B9F7-8F30A301B207', bounds: [0, 0, WINDOW[0], WINDOW[1]], scale: 2, refresh_hz: 120, next_vsync: FLICKS / 120, color_space: 'p3' };

export function scenario(evidence: string, doc: string, calls: JsonObject[]): JsonObject {
  return {
    evidence, sessions: SESSIONS, processes: PROCESSES, clock: { lead: FLICKS / 500, check: FLICKS / 2000 }, displays: [DISPLAY], window: WINDOW,
    panels: { p1: { rect: [0, 0, 480, 240] } }, docs: { [doc]: { panel: 'p1' } }, calls,
  };
}

export class Script {
  readonly calls: JsonObject[] = [];
  private last = 0;
  add(c: JsonObject, at: number): number {
    this.last = Math.max(this.last + 1, Math.round(at));
    this.calls.push({ ...c, at: this.last });
    return this.calls.length - 1;
  }
  atOf(i: number): number { return this.calls[i]!['at'] as number; }
  present(doc: string, document: JsonObject): number { return this.add({ call: 'deep_show', session: SESSION, doc, document, include: ['issues'] }, 1); }
}

export function runShow(bin: string, sc: JsonObject, what: string): JsonObject[] {
  const r = spawnSync(bin, ['run'], {
    cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 512 * MIB,
    // deadline: one scenario of a few hundred calls answers in seconds; two minutes means it hung
    timeout: 120_000, killSignal: 'SIGKILL',
  });
  expect(r.error?.message ?? '', `${what}: deep-show run finishes`).toBe('');
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(r.status, `${what}: deep-show run exits 0; stdout ${redact((r.stdout ?? '').slice(0, 600))}; stderr ${redact((r.stderr ?? '').slice(-1500))}`).toBe(0);
  let line: JsonValue = lines[lines.length - 1] ?? '';
  try { line = JSON.parse(String(line)) as JsonValue; } catch { line = String(line); }
  const out = obj(line, `${what}: the answer`);
  expect(out['ok'], `${what}: deep-show run takes the scenario: ${show(out)}`).toBe(true);
  const replies = arr(out['replies'], `${what}: replies`).map((x, i) => obj(x, `${what}: replies[${i}]`));
  expect(replies.length, `${what}: one reply per call`).toBe(arr(sc['calls'], 'calls').length);
  return replies;
}

export function runInput(bin: string, lines: JsonObject[], what: string): JsonObject[] {
  const r = spawnSync(bin, ['input'], {
    cwd: REPO, input: `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 256 * MIB,
    // deadline: a session of some 1,800 ops answers in well under a second; two minutes means it hung
    timeout: 120_000, killSignal: 'SIGKILL',
  });
  expect(r.status, `${what}: deep-input input exits 0; stderr ${redact((r.stderr ?? '').slice(-1500))}`).toBe(0);
  const out = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(out.length, `${what}: one answer per session`).toBe(lines.length);
  return out.map((l, i) => {
    let parsed: JsonValue;
    try { parsed = JSON.parse(l) as JsonValue; } catch { parsed = l; }
    const a = obj(parsed, `${what}: answer ${i}`);
    expect(a['ok'], `${what}: deep-input plays session ${i}: ${show(a, 800)}`).toBe(true);
    return a;
  });
}

export function presented(reply: JsonObject, what: string): void {
  const issues = Array.isArray(reply['issues']) ? reply['issues'] : [];
  const errors = issues.filter((i) => isObject(i) && i['severity'] === 'error');
  expect(reply['outcome'], `${what} is presented: ${show(reply['issues'] ?? reply, 2000)}`).toBe('presented');
  expect(errors.map((e) => show(e, 400)), `${what} is presented with no error`).toEqual([]);
}

const ordered = (items: Record<string, JsonObject>): JsonObject =>
  Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${String(k).padStart(4, '0')}`, ...item }]));

export function piece(title: string, controls: JsonObject): JsonObject {
  return {
    format: 1, profile: 'figure', title, description: 'A #207 budget fixture: a still page under its controls.', size: [480, 240], seed: 207, camera: 'cam',
    transport: { span: '12s', frame_rate: [60, 1] }, requires: { modules: { input: '^1' } },
    items: ordered({
      cam: { kind: 'camera@1', params: { projection: 'orthographic', target: [240, 120, 0], view_width: 480 } },
      floor: { kind: 'rect@1', role: 'part', params: { box: [40, 160, 400, 40], paint: { fill: { role: 'muted' } } } },
    }),
    controls,
  };
}
export const LEVEL: JsonObject = { kind: 'slider', class: 'document', label: 'Level', role: 'slider', range: [0, 127], default: 64, increment: 1 };
export const hardwareControl = (): JsonObject => ({ kind: 'device', class: 'document', label: 'Notes', role: 'application', device: { class: 'midi@1' }, fallback: 'level' });
export const bridgeControl = (): JsonObject => ({ kind: 'device', class: 'document', label: 'Gear notes', role: 'application', device: { class: 'midi@1', from: PLUGIN }, fallback: 'level' });
export const plainPiece = (): JsonObject => piece('#207 plain', { level: LEVEL, lamp: { kind: 'toggle', class: 'document', label: 'Lamp', role: 'switch', default: false } });
export const notesPiece = (): JsonObject => piece('#207 notes', { notes: hardwareControl(), level: LEVEL });
export const gearPiece = (): JsonObject => piece('#207 gear', { bridged: bridgeControl(), level: LEVEL });
export const MANIFEST: JsonObject = { access: { words: ['device:midi@1'] }, devices: { 'midi@1': {} } };

export function p99(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(0.99 * sorted.length) - 1)]!;
}

export interface Timed { reading: number; idle: number | null; load: Load; ms: number; samples: number }
export function timedRun(b: Bench, once: () => number[], reduce: (all: number[]) => number): Timed {
  const start = loadavg()[0]!;
  const mark = b.idleMark();
  const began = performance.now();
  const all: number[] = [];
  do all.push(...once()); while (performance.now() - began < RUN_MS);
  const idle = b.idleSince(mark);
  const ms = performance.now() - began;
  return { reading: reduce(all), idle, load: { start, end: loadavg()[0]! }, ms, samples: all.length };
}

export interface Judged { status: string; shown: string; mustPass: boolean }
export function judge(b: Bench, fp: JsonObject, name: string, limit: number, runs: Timed[]): Judged {
  const idle = runs.map((r) => r.idle);
  const loads = runs.map((r) => r.load);
  const verdict = b.judgeLimit({ limit, runs: runs.map((r) => r.reading), fingerprint: fp, loads, idle });
  const shown = `${name} against ${limit} ns: ${verdict.status}, runs ${show(runs.map((r) => Math.round(r.reading)))} ns over ${show(runs.map((r) => r.samples))} samples in ${show(runs.map((r) => Math.round(r.ms)))} ms, idle ${show(idle)} thousandths of a core, loads ${show(loads)} (planted above the ${CORES} cores), ${verdict.reason ?? ''}`;
  console.log(`${ID} ${shown}`);
  const mustPass = unfit(b, fp) === '' && idle.every((i) => i !== null && i >= 1000);
  return { status: verdict.status, shown, mustPass };
}
