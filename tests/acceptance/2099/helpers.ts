import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUST_BINS = ['/opt/homebrew/opt/rustup/bin', join(process.env['HOME'] ?? '/', '.cargo', 'bin')].filter((d) => existsSync(d));
const CARGO_ENV: NodeJS.ProcessEnv = {
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  ...(RUST_BINS.length ? { PATH: `${RUST_BINS.join(':')}:${process.env['PATH'] ?? ''}` } : {}),
};

export const ID = '#2099.73983bd0';
export const TIMEOUT = 5_400_000;
export const MIB = 1024 * 1024;
export const FLICKS = 705_600_000;
export const stepOf = (hz: number): number => FLICKS / hz;
const HASH64 = /^[0-9a-f]{16}$/;

export function buildFirst(fn: () => void): void {
  beforeAll(() => { try { fn(); } catch { return; } }, TIMEOUT);
}
export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };

export function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export const show = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 1500) ?? 'undefined';
export function obj(value: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(value), `${what} is an object, got ${show(value)}`).toBe(true);
  return value as JsonObject;
}
export function arr(value: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(value), `${what} is an array, got ${show(value)}`).toBe(true);
  return value as JsonValue[];
}
export function int(value: JsonValue | undefined, what: string): number {
  expect(typeof value === 'number' && Number.isSafeInteger(value), `${what} is an integer, got ${show(value)}`).toBe(true);
  return value as number;
}
export function str(value: JsonValue | undefined, what: string): string {
  expect(typeof value, `${what} is a string, got ${show(value)}`).toBe('string');
  return value as string;
}
export const sha256 = (bytes: Buffer | string): string => createHash('sha256').update(bytes).digest('hex');
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const temporary: string[] = [];
export function tempFolder(prefix: string): string { const d = mkdtempSync(join(tmpdir(), prefix)); temporary.push(d); return d; }
afterAll(() => { for (const d of temporary.splice(0)) rmSync(d, { recursive: true, force: true }); });
export const savesDir = (): string => tempFolder('deep-2099-saves-');

export interface Program { name: string; bytes: Buffer; b64: string; sha: string }

function cargo(args: string[], cwd: string, env: NodeJS.ProcessEnv): string {
  const run = spawnSync('cargo', args, { cwd, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...CARGO_ENV, ...env } });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${args.join(' ')} failed:\n${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Updating|Locking|was not used|^help:|^\s{6}/.test(l)).join('\n').slice(-4000)}`;
  return '';
}

const WAT_DIR = join(HERE, 'wat');
const WAT_TARGET = join(TARGET, 'acceptance-2099-wat');
let watBin = '';
function assembler(): string {
  if (watBin) return watBin;
  const error = cargo(['build', '--locked', '--manifest-path', join(WAT_DIR, 'Cargo.toml')], WAT_DIR, { CARGO_TARGET_DIR: WAT_TARGET });
  if (error) blocked(`this suite's assembler (tests/acceptance/2099/wat) didn't build: ${error}`);
  watBin = join(WAT_TARGET, 'debug', 'acceptance-2099-wat');
  return watBin;
}
const assembled = new Map<string, Program>();
export function assemble(name: string, text: string): Program {
  const known = assembled.get(`${name}\n${text}`);
  if (known) return known;
  const dir = tempFolder('deep-2099-wat-');
  const file = join(dir, `${name}.wat`);
  writeFileSync(file, text);
  const run = spawnSync(assembler(), [dir, file], { encoding: 'utf8', maxBuffer: 64 * MIB });
  if (run.status !== 0) throw Error(`the assembler refused ${name}: ${run.stderr.slice(-2000)}`);
  const bytes = readFileSync(join(dir, `${name}.wasm`));
  const p = { name, bytes, b64: bytes.toString('base64'), sha: sha256(bytes) };
  assembled.set(`${name}\n${text}`, p);
  return p;
}

export type Planted = 'save_drops_linear_previous';

interface Started { status: number | null; signal: NodeJS.Signals | null; timedOut: boolean; lines: JsonValue[]; stdout: string; stderr: string }
function start(cmd: string, args: string[], inputs: JsonValue[]): Started {
  const text = inputs.map((v) => JSON.stringify(v)).join('\n');
  const run = spawnSync(cmd, args, { cwd: REPO, input: `${text}\n`, encoding: 'utf8', maxBuffer: 2048 * MIB, timeout: 3_600_000, killSignal: 'SIGKILL' });
  const code = (run.error as NodeJS.ErrnoException | undefined)?.code;
  const timedOut = code === 'ETIMEDOUT';
  if (run.error && !timedOut && code !== 'EPIPE') throw Error(`${cmd} ${args.join(' ')}: ${run.error.message}`);
  const stdout = run.stdout ?? '';
  const lines = stdout.split('\n').filter((l) => l !== '').map((l) => { try { return JSON.parse(l) as JsonValue; } catch { return l; } });
  return { status: run.status, signal: run.signal, timedOut, lines, stdout, stderr: run.stderr ?? '' };
}

let binsDir = '';
let builtLogic: { bin: string; error: string } | undefined;
export function logicBin(): string {
  if (!builtLogic) {
    if (!binsDir) binsDir = tempFolder('deep-2099-bins-');
    const bin = join(binsDir, 'deep-logic');
    const error = cargo(['build', '--locked', '--bin', 'deep-logic'], REPO, {});
    if (error === '') copyFileSync(join(TARGET, 'debug', 'deep-logic'), bin);
    builtLogic = { bin, error };
  }
  expect(builtLogic.error, 'deep-logic builds on this host (cargo build --locked --bin deep-logic)').toBe('');
  return builtLogic.bin;
}

export function run(calls: JsonObject[], planted: Planted[] = []): JsonObject[] {
  const args = planted.flatMap((p) => ['--planted', p]);
  const what = `deep-logic ${args.join(' ')} on ${process.platform}/${process.arch}`;
  const s = start(logicBin(), args, calls);
  expect(s.timedOut, `${what} finished within its timeout`).toBe(false);
  expect(s.status, `${what} exits 0 (${s.signal ?? 'no signal'}); stdout: ${s.stdout.slice(0, 1500)}; stderr: ${s.stderr.slice(-1500)}`).toBe(0);
  expect(s.lines.length, `${what}: one reply per call (stdout: ${s.stdout.slice(0, 600)})`).toBe(calls.length);
  return s.lines.map((l, i) => obj(l, `${what}: reply ${i} (to ${show(calls[i]).slice(0, 160)})`));
}

export type WriteType = 'i32' | 'f64';
export interface ItemSpec {
  program: Program;
  step_rate: number;
  reads?: string[];
  writes: Record<string, { type: WriteType; count?: number; interpolate?: 'linear' | 'hold' }>;
  checkpoint?: { every: number; budget: number };
  saves?: { slots: number; request: string };
  more?: JsonObject;
}
export interface PieceSpec { seed: number; items: Record<string, ItemSpec>; controls?: string[]; sources?: JsonObject; assets?: Buffer[] }
export function piece(p: PieceSpec): JsonObject {
  const assets: JsonObject = {};
  const items: JsonObject = {};
  for (const b of p.assets ?? []) assets[sha256(b)] = b.toString('base64');
  for (const [id, spec] of Object.entries(p.items)) {
    assets[spec.program.sha] = spec.program.b64;
    const params: JsonObject = { program: spec.program.sha, step_rate: spec.step_rate, writes: spec.writes as unknown as JsonObject };
    if (spec.reads) params['reads'] = spec.reads;
    if (spec.checkpoint) params['checkpoint'] = spec.checkpoint;
    if (spec.saves) params['saves'] = spec.saves;
    Object.assign(params, spec.more ?? {});
    items[id] = { kind: 'logic@1', params };
  }
  return {
    seed: p.seed,
    ...(p.controls ? { controls: Object.fromEntries(p.controls.map((c) => [c, { kind: 'slider' }])) } : {}),
    ...(p.sources ? { sources: p.sources } : {}),
    items, assets,
  };
}
export interface Entry { t: number; seq: number; control: string; value: number; writer: 'you'; player: number }
export const yours = (control: string, k: number, value: number, hz: number): Entry => ({ t: k * stepOf(hz), seq: 0, control, value, writer: 'you', player: 1 });

export interface FrameSpan { from: number; count: number; arrays: string[] }
export const checkCall = (p: JsonObject): JsonObject => ({ call: 'check', piece: p });
export const bakeCall = (p: JsonObject, b: { track: Entry[]; steps: number; saves_dir?: string; frames?: FrameSpan[] }): JsonObject => ({
  call: 'bake', piece: p, track: b.track as unknown as JsonValue, steps: b.steps,
  ...(b.saves_dir ? { saves_dir: b.saves_dir } : {}),
  ...(b.frames ? { frames: b.frames as unknown as JsonValue } : {}),
});
export const openSaveCall = (p: JsonObject, o: { saves_dir: string; slot: number; track: Entry[]; steps: number; frames: FrameSpan[] }): JsonObject => ({
  call: 'open_save', piece: p, saves_dir: o.saves_dir, slot: o.slot, track: o.track as unknown as JsonValue, steps: o.steps, frames: o.frames as unknown as JsonValue,
});

export interface Layout { entries: { region: string; name: string; offset: number }[] }
export function entryAt(l: Layout, region: 'reads' | 'writes', name: string): number {
  const e = l.entries.find((x) => x.region === region && x.name === name);
  if (!e) throw Error(`the layout has no ${region} entry ${name}: ${JSON.stringify(l.entries)}`);
  return e.offset;
}
export function layoutFor(probe: Program, reads: string[], writes: ItemSpec['writes'], step_rate: number): Layout {
  const [reply] = run([checkCall(piece({ seed: 2099, controls: reads, items: { probe: { program: probe, reads, writes, step_rate } } }))]);
  expect(reply!['ok'], `check of the layout probe admits it: ${show(reply)}`).toBe(true);
  const l = obj(obj(obj(reply!['items'], 'check.items')['probe'], 'check.items.probe')['layout'], 'check.items.probe.layout');
  return { entries: arr(l['entries'], 'layout.entries').map((e, i) => {
    const x = obj(e, `layout.entries[${i}]`);
    return { region: str(x['region'], 'region'), name: str(x['name'], 'name'), offset: int(x['offset'], 'offset') };
  }) };
}

export interface StepRecord { step: number; row: string }
export interface Checkpoint { step: number; deep_hash: string }
export interface Frame { t: number; arrays: Record<string, JsonValue[]> }
export interface Baked { steps: StepRecord[]; checkpoints: Record<string, Checkpoint[]>; saves: { step: number; deep_hash: Record<string, string> }[]; frames: Frame[][] }
export interface Opened extends Baked { step: number; via: string; deep_hash: Record<string, string> }

function stepsOf(v: JsonValue | undefined, what: string): StepRecord[] {
  return arr(v, what).map((s, i) => {
    const o = obj(s, `${what}[${i}]`);
    const items = Object.entries(obj(o['items'], `${what}[${i}].items`)).sort().map(([id, x]) => [id, obj(x, `${what}[${i}].items.${id}`)['hash'] ?? null]);
    const arrays = Object.entries(obj(o['arrays'] ?? {}, `${what}[${i}].arrays`)).sort();
    const step = int(o['step'], `${what}[${i}].step`);
    return { step, row: JSON.stringify([step, items, arrays]) };
  });
}
function hashesOf(v: JsonValue | undefined, what: string): Record<string, string> {
  return Object.fromEntries(Object.entries(obj(v, what)).map(([id, h]) => {
    const s = str(h, `${what}.${id}`);
    expect(s, `${what}.${id} is 16 hex digits`).toMatch(HASH64);
    return [id, s];
  }));
}
function checkpointsOf(v: JsonValue | undefined, what: string): Record<string, Checkpoint[]> {
  return Object.fromEntries(Object.entries(obj(v ?? {}, what)).map(([id, list]) => [id, arr(list, `${what}.${id}`).map((c, i) => {
    const o = obj(c, `${what}.${id}[${i}]`);
    const deep = str(o['deep_hash'], `${what}.${id}[${i}].deep_hash`);
    expect(deep, `${what}.${id}[${i}].deep_hash is 16 hex digits`).toMatch(HASH64);
    return { step: int(o['step'], `${what}.${id}[${i}].step`), deep_hash: deep };
  })]));
}
function framesOf(v: JsonValue | undefined, what: string): Frame[][] {
  return arr(v ?? [], what).map((span, i) => arr(span, `${what}[${i}]`).map((f, j) => {
    const o = obj(f, `${what}[${i}][${j}]`);
    return { t: int(o['t'], `${what}[${i}][${j}].t`), arrays: Object.fromEntries(Object.entries(obj(o['arrays'], `${what}[${i}][${j}].arrays`)).map(([k, x]) => [k, arr(x, `${what}[${i}][${j}].arrays.${k}`)])) };
  }));
}
function savesOf(v: JsonValue | undefined, what: string): Baked['saves'] {
  return arr(v ?? [], what).map((s, i) => {
    const o = obj(s, `${what}[${i}]`);
    return { step: int(o['step'], `${what}[${i}].step`), deep_hash: hashesOf(o['deep_hash'], `${what}[${i}].deep_hash`) };
  });
}
export function bakedOf(reply: JsonObject, what: string): Baked {
  expect(reply['ok'], `${what} baked the piece (ok: true): ${show(reply)}`).toBe(true);
  return { steps: stepsOf(reply['steps'], `${what}.steps`), checkpoints: checkpointsOf(reply['checkpoints'], `${what}.checkpoints`), saves: savesOf(reply['saves'], `${what}.saves`), frames: framesOf(reply['frames'], `${what}.frames`) };
}
export function openedOf(reply: JsonObject, what: string): Opened {
  expect(reply['ok'], `${what} opened a save (ok: true): ${show(reply)}`).toBe(true);
  const o = obj(reply['opened'], `${what}.opened`);
  return {
    ...bakedOf(reply, what),
    step: int(o['step'], `${what}.opened.step`), via: str(o['via'], `${what}.opened.via`), deep_hash: hashesOf(reply['deep_hash'], `${what}.deep_hash`),
  };
}

export function firstStepDiff(a: StepRecord[], b: StepRecord[]): string | null {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i]?.row !== b[i]?.row) return `step ${a[i]?.step ?? b[i]?.step}: ${(a[i]?.row ?? '(none)').slice(0, 300)} against ${(b[i]?.row ?? '(none)').slice(0, 300)}`;
  }
  return null;
}
export function firstCheckpointDiff(opened: Record<string, Checkpoint[]>, neverQuit: Record<string, Checkpoint[]>, items: string[]): { step: number; item: string; got: string | undefined; want: string | undefined } | null {
  for (const item of items) {
    const want = new Map((neverQuit[item] ?? []).map((c) => [c.step, c.deep_hash]));
    const list = opened[item] ?? [];
    if (list.length === 0) return { step: -1, item, got: undefined, want: undefined };
    for (const c of list) if (want.get(c.step) !== c.deep_hash) return { step: c.step, item, got: c.deep_hash, want: want.get(c.step) };
  }
  return null;
}
export function bitEqual(a: JsonValue | undefined, b: JsonValue | undefined): boolean {
  if (typeof a === 'number' && typeof b === 'number') {
    const x = Buffer.alloc(8); const y = Buffer.alloc(8);
    x.writeDoubleLE(a); y.writeDoubleLE(b);
    return x.equals(y);
  }
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => bitEqual(v, b[i]));
  return JSON.stringify(a) === JSON.stringify(b);
}
export function firstFrameDiff(a: Frame[], b: Frame[]): { frame: number; t: number; array: string } | null {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i]; const y = b[i];
    if (!x || !y || x.t !== y.t) return { frame: i, t: x?.t ?? y?.t ?? -1, array: '(the frame itself)' };
    for (const name of [...new Set([...Object.keys(x.arrays), ...Object.keys(y.arrays)])].sort()) {
      if (!bitEqual(x.arrays[name], y.arrays[name])) return { frame: i, t: x.t, array: name };
    }
  }
  return null;
}
