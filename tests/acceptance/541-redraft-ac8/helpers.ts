import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, vi } from 'vitest';

vi.setConfig({ testTimeout: 3_600_000, hookTimeout: 3_600_000 });

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const CARGO_ENV: NodeJS.ProcessEnv = {
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
};
const MIB = 1024 * 1024;
const RUN_TIMEOUT = 1_800_000;

const FLICKS = 705_600_000;
const STEP = FLICKS / 60;
export const atSeconds = (s: number): number => Math.round(s * FLICKS);

const CRITERION_8 = '#541.e0eb18c0';
export function criterion8(text: string): string {
  const id = `#541.${createHash('sha256').update(text.trim().replace(/\s+/g, ' ')).digest('hex').slice(0, 8)}`;
  if (id !== CRITERION_8) throw Error(`criterion 8 as this file quotes it hashes to ${id}; the issue's criterion 8 is ${CRITERION_8}`);
  return `AC8 ${id}`;
}

const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}; this is not a pass`); };

const swaps: [string, string][] = [[resolve(REPO), '<checkout>'], [`/private${tmpdir()}`, '<tmp>'], [tmpdir(), '<tmp>'], [homedir(), '~']];
function redact(text: string): string {
  let out = text;
  for (const [from, to] of swaps) if (from) out = out.split(from).join(to);
  return out;
}
const show = (v: unknown, limit = 1500): string => redact(JSON.stringify(v)?.slice(0, limit) ?? 'undefined');

const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${show(v, 600)}`).toBe(true);
  return v as JsonObject;
}
function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${show(v, 600)}`).toBe(true);
  return v as JsonValue[];
}
function num(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a number, got ${show(v, 300)}`).toBe(true);
  return v as number;
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 20).join('\n  ')}`).toEqual([]);
}

let binsDir = '';
let builtDeepInput: { bin: string; error: string } | null = null;
function buildDeepInput(): { bin: string; error: string } {
  if (builtDeepInput) return builtDeepInput;
  if (!binsDir) binsDir = mkdtempSync(join(tmpdir(), 'deep-541-ac8-bins-'));
  const bin = join(binsDir, 'deep-input');
  const args = ['build', '--locked', '--bin', 'deep-input'];
  const run = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...CARGO_ENV } });
  let error = '';
  if (run.error) error = `cargo could not run: ${run.error.message}`;
  else if (run.status !== 0) error = redact(`cargo ${args.join(' ')} failed:\n${(run.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download|Updating|Locking|was not used|^warning|^\s*(\||=|-->)|^\s*\d+ \|/.test(l)).join('\n').slice(-4000)}`);
  if (error === '') copyFileSync(join(TARGET, 'debug', 'deep-input'), bin);
  builtDeepInput = { bin, error };
  return builtDeepInput;
}
export function prebuildDeepInput(): void {
  beforeAll(() => { buildDeepInput(); });
}
function deepInput(): string {
  const out = buildDeepInput();
  if (/cargo could not run/.test(out.error)) blocked(`${out.error}: this machine lacks the Rust toolchain`);
  expect(out.error, 'deep-input builds on this host: cargo build --locked --bin deep-input').toBe('');
  return out.bin;
}
afterAll(() => { if (binsDir) rmSync(binsDir, { recursive: true, force: true }); binsDir = ''; builtDeepInput = null; });

const PAGE: [number, number] = [480, 240];
const camera: JsonObject = { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [PAGE[0] / 2, PAGE[1] / 2, 0], view_width: PAGE[0] } };
const floor: JsonObject = { id: 'floor', kind: 'rect@1', name: 'Floor', role: 'part', order: 'a1', params: { box: [40, 160, 400, 40], paint: { fill: { role: 'muted' } } } };
const sixtyHertzRules: JsonObject = { id: 'rules', kind: 'logic@1', name: 'Rules', order: 'a9', params: { program: '0'.repeat(64), step_rate: 60, reads: ['moves'], writes: {} } };

export function pieceWhoseLeftStickIsShaped(id: string, shape: JsonObject): JsonObject {
  return {
    format: 1, id, profile: 'figure', title: `#541 ${id}`, description: `The #541 acceptance tests' document ${id}.`, size: PAGE, seed: 541, camera: 'cam',
    transport: { span: '12s', frame_rate: [60, 1] }, requires: { modules: { input: '^1' } },
    items: { cam: camera, floor, rules: sixtyHertzRules },
    controls: {
      moves: { kind: 'actions', class: 'document', label: 'Moves', role: 'application', actions: { jump: { keys: ['Space'] } }, contexts: { play: ['jump'] }, sticks: { left: { dead_zone: 0.2, ...shape } } },
    },
  };
}

export interface Entry { control: string; t: number; step: number; value: JsonValue; writer: string; serial: number | null }
function entriesOf(list: JsonValue | undefined, what: string): Entry[] {
  return arr(list, what).map((e, i) => {
    const o = obj(e, `${what}[${i}]`);
    const t = num(o['t'], `${what}[${i}].t`);
    return { control: String(o['control'] ?? ''), t, step: t / STEP, value: o['value'] ?? null, writer: String(o['writer'] ?? ''), serial: typeof o['serial'] === 'number' ? o['serial'] : null };
  });
}
export const named = (e: Entry): string => `the entry {control: ${e.control}, step ${Number.isInteger(e.step) ? e.step : e.step.toFixed(3)}, value ${show(e.value, 200)}}`;
export const stickEntry = (stick: 'left' | 'right', x: number, y: number): JsonObject => ({ stick, x, y });
export const same = (a: unknown, b: unknown): boolean => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
function canon(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canon);
  if (typeof v === 'object' && v !== null) return Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon((v as Record<string, unknown>)[k])]));
  return v;
}

export function trackOfOneSession(doc: JsonObject, ops: JsonObject[], what: string): Entry[] {
  const line = { doc, viewport: [480, 240], fps: [60, 1], ops };
  const r = spawnSync(deepInput(), ['input'], { cwd: REPO, input: `${JSON.stringify(line)}\n`, encoding: 'utf8', maxBuffer: 256 * MIB, timeout: RUN_TIMEOUT, killSignal: 'SIGKILL' });
  expect(r.status, `${what}: deep-input input exits 0; stderr: ${redact((r.stderr ?? '').slice(-1500))}`).toBe(0);
  const out = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(out.length, `${what}: one answer per session`).toBe(1);
  let parsed: JsonValue;
  try { parsed = JSON.parse(out[0]!) as JsonValue; } catch { parsed = out[0]!; }
  const a = obj(parsed, `${what} at 60 frames a second: the answer`);
  expect(a['ok'], `${what} at 60 frames a second: deep-input plays the session (ok: true); it answered ${show(a, 800)}`).toBe(true);
  return entriesOf(a['track'], `${what} at 60 frames a second: track`);
}
