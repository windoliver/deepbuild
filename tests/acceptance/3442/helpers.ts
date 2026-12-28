import { spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, expect } from 'vitest';
import { isObject, type Json, type JsonObject } from './programs.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');

export const CRITERIA = {
  cap: '#3442.eec48b10', largest: '#3442.b6b11c27', bake: '#3442.b9e678dd',
  missing: '#3442.43e8505c', traps: '#3442.e3dd5876', budget: '#3442.7e25e3a8',
} as const;

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}; this is not a pass`); };
export const brief = (v: unknown, n = 800): string => (JSON.stringify(v) ?? String(v)).slice(0, n);
export function expectNoProblems(problems: readonly string[], what: string): void {
  expect(problems, `${what}: ${problems.length} ${problems.length === 1 ? 'problem' : 'problems'}\n  ${problems.slice(0, 20).join('\n  ')}\n`).toEqual([]);
}
export function expectProblemNaming(problems: readonly string[], names: readonly string[], what: string): void {
  expect(problems.length, `${what}: the judge that passes the work must fail this wrong one, and it found nothing`).toBeGreaterThan(0);
  expect(problems.some((p) => names.every((n) => p.includes(n))), `${what}: one finding names ${names.join(' and ')}; the findings were:\n  ${problems.join('\n  ')}`).toBe(true);
}

export const FUEL_CAP = 10_000_000;
export const CLASSES = ['core_view', 'data_view', 'figure', 'work_product', 'showpiece', 'export'] as const;
export const FRAME_CPU_NS: Record<string, number | null> = {
  core_view: 2_000_000, data_view: 2_000_000, figure: 4_000_000, work_product: 4_000_000, showpiece: 4_000_000, export: null,
};
export const FOUR_MS = ['figure', 'work_product', 'showpiece'] as const;
export const RATES = [30, 60, 120] as const;
export const HOSTS = ['app', 'web'] as const;
type Host = (typeof HOSTS)[number];

export interface Reading { model: string; app: number; web: number }
export const MAC17_10: Reading = { model: 'Mac17,10', app: 0.25, web: 0.391 };
export const MAC15_7: Reading = { model: 'Mac15,7', app: 0.40, web: 0.62 };
export const MAC15_12: Reading = { model: 'Mac15,12', app: 0.37, web: 0.58 };
export const THREE: readonly Reading[] = [MAC17_10, MAC15_7, MAC15_12];
const CHIPS: Record<string, string> = { 'Mac17,10': 'Apple M5 Max', 'Mac15,7': 'Apple M3 Pro', 'Mac15,12': 'Apple M3' };

function readingOf(r: Reading): JsonObject {
  return {
    fingerprint: { model: r.model, chip: CHIPS[r.model] ?? 'Apple M5 Max', memoryBytes: 68719476736, power: 'ac', lowPowerMode: false, thermalState: 'nominal', macosBuild: '26B8119' },
    build: { profile: 'release', toolchain: 'rustc 1.99.1 (58cf8f9c3 2026-10-13)' },
    engines: { app: 'wasmtime 49.0.5', web: 'HeadlessChrome/157.0.0.0' },
    fuel: { bench: 4800007, twin: 47 },
    steps: 20,
    runs: { app: [r.app, r.app, r.app, r.app, r.app], web: [r.web, r.web, r.web, r.web, r.web] },
    fixed: { at: { 1: 1375, 100: 142333, 1000: 1689500 }, per_item_ns: 1689.5 },
    ns_per_fuel: { app: r.app, web: r.web },
  };
}
export const recordOf = (readings: readonly Reading[]): JsonObject => ({ readings: readings.map(readingOf) });

const supplied = process.env['DEEP_BIN_DIR'];
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
function cargoEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
    CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
  };
  delete env['CARGO_TARGET_DIR'];
  return env;
}
function executable(path: string, from: string): string {
  try { accessSync(path, constants.X_OK); } catch { blocked(`${path.slice(path.lastIndexOf('/') + 1)} is missing or not executable (${from})`); }
  return path;
}
let built = false;
function binary(name: 'deep-logic' | 'deep-show'): string {
  if (supplied !== undefined) return executable(join(resolve(supplied), name), 'DEEP_BIN_DIR');
  if (!built) {
    const run = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-logic', '--bin', 'deep-show'], { cwd: REPO, env: cargoEnv(), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (run.error || run.status !== 0) blocked(`cargo build --locked --bin deep-logic --bin deep-show failed: ${run.error?.message ?? run.stderr.slice(-3000)}`);
    built = true;
  }
  return executable(join(REPO, 'target', 'debug', name), 'target/debug');
}
const logicBin = (): string => binary('deep-logic');
const showBin = (): string => binary('deep-show');
// deadline: a first debug build of deep-logic and deep-show; it only turns a stuck cargo into a failure
const FIRST_BUILD_MS = 18 * 60_000;
export function prebuild(): void {
  beforeAll(() => { try { logicBin(); showBin(); } catch {} }, FIRST_BUILD_MS);
}
// deadline: one process's calls; it only turns a hung process into a failure
const RUN_MS = 4 * 60_000;
// deadline: one test's builds and calls together; it only turns a hang into a failure
export const TEST_MS = 19 * 60_000;

function withRecord<T>(record: JsonObject | undefined, fn: (args: string[]) => T): T {
  if (!record) return fn([]);
  const dir = mkdtempSync(join(tmpdir(), 'deep-3442-record-'));
  try {
    const file = join(dir, 'metering.json');
    writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`);
    return fn(['--metering', file]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
function answersOf(bin: string, args: string[], lines: JsonObject[], what: string): JsonObject[] {
  const ran = spawnSync(bin, args, { cwd: REPO, input: `${lines.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: RUN_MS, killSignal: 'SIGKILL' });
  const code = (ran.error as NodeJS.ErrnoException | undefined)?.code;
  if (ran.error && code !== 'ETIMEDOUT' && code !== 'EPIPE') blocked(`${what} couldn't run: ${ran.error.message}`);
  const stdout = ran.stdout ?? '';
  expect(code, `${what} ends within ${RUN_MS / 1000} s`).not.toBe('ETIMEDOUT');
  expect(ran.status, `${what} exits 0 (${ran.signal ?? 'no signal'}); its output: ${stdout.slice(0, 600)}; stderr: ${(ran.stderr ?? '').slice(-1200)}`).toBe(0);
  const replies = stdout.split('\n').filter((l) => l !== '').map((l): Json => { try { return JSON.parse(l) as Json; } catch { return l; } });
  expect(replies.length, `${what} answers each line once: ${stdout.slice(0, 600)}`).toBe(lines.length);
  return replies.map((r, i) => {
    expect(isObject(r), `${what}: reply ${i} is a JSON object, got ${brief(r)}`).toBe(true);
    return r as JsonObject;
  });
}
const named = (bin: string, args: string[]): string => [bin, ...args.map((a) => (a.endsWith('metering.json') ? '<record>' : a))].join(' ');

export function logicAnswers(calls: JsonObject[], record?: JsonObject): JsonObject[] {
  return withRecord(record, (args) => answersOf(logicBin(), args, calls, named('deep-logic', args)));
}
export function showAnswers(calls: JsonObject[], record?: JsonObject): JsonObject[] {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-3442-evidence-'));
  try {
    return withRecord(record, (args) => {
      const what = named('deep-show run', args);
      const [out] = answersOf(showBin(), ['run', ...args], [{ evidence, calls }], what);
      expect(out!['ok'], `${what} took the scenario: ${brief(out)}`).toBe(true);
      const replies = Array.isArray(out!['replies']) ? out!['replies'] : [];
      expect(replies.length, `${what} answers each call once: ${brief(out)}`).toBe(calls.length);
      return replies.map((r, i) => {
        expect(isObject(r), `${what}: reply ${i} is a JSON object, got ${brief(r)}`).toBe(true);
        return r as JsonObject;
      });
    });
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

export type Table = Record<string, Record<string, Record<string, number>>>;
interface Published { table: Table; restsOn: Json | undefined; raw: JsonObject }
export function stepCeilings(record?: JsonObject): Published {
  const [reply] = showAnswers([{ call: 'deep_kinds', op: 'step_ceilings' }], record);
  const what = `deep_kinds step_ceilings${record ? ' under the test\'s record' : ''}`;
  expect(reply!['error'], `${what} answers, not refuses: ${brief(reply)}`).toBeUndefined();
  const t = reply!['step_ceilings'];
  expect(isObject(t), `${what}: step_ceilings is an object: ${brief(reply)}`).toBe(true);
  const table: Table = {};
  for (const [rate, classes] of Object.entries(t as JsonObject)) {
    table[rate] = {};
    for (const [cls, hosts] of Object.entries(isObject(classes) ? classes : {})) {
      table[rate]![cls] = Object.fromEntries(Object.entries(isObject(hosts) ? hosts : {}).map(([h, v]) => [h, typeof v === 'number' ? v : Number.NaN]));
    }
  }
  return { table, restsOn: reply!['rests_on'], raw: reply! };
}

export const budgetCall = (piece: JsonObject, steps: number, on: Host[]): JsonObject => ({ call: 'budget', piece, track: [], steps, fuel_share: 1, on });

interface Failure { rule: string; item: Json; step: Json; host: Json; fuel: Json; ceiling: Json; mac: Json; raw: JsonObject }
export interface Budget {
  verdict: string; failures: Failure[];
  items: Record<string, { step: Json; fuel: Json; ceiling: Record<string, Json>; pipelined: Json }>;
  restsOn: Json | undefined; raw: JsonObject;
}
export function budgetOf(reply: JsonObject, what: string): Budget {
  expect(reply['ok'], `${what} ran (ok: true): ${brief(reply)}`).toBe(true);
  expect(reply['kind'], `${what} is logic.budget`).toBe('logic.budget');
  const failures = (Array.isArray(reply['failures']) ? reply['failures'] : []).filter(isObject).map((f): Failure => ({
    rule: String(f['rule']), item: f['item'] ?? null, step: f['step'] ?? null, host: f['host'] ?? null, fuel: f['fuel'] ?? null, ceiling: f['ceiling'] ?? null, mac: f['mac'] ?? null, raw: f,
  }));
  const report = isObject(reply['report']) ? reply['report'] : {};
  const items = Object.fromEntries(Object.entries(isObject(report['items']) ? report['items'] : {}).map(([id, v]) => {
    const o = isObject(v) ? v : {};
    return [id, { step: o['step'] ?? null, fuel: o['fuel'] ?? null, ceiling: isObject(o['ceiling']) ? o['ceiling'] : {}, pipelined: o['pipelined'] ?? null }];
  }));
  return { verdict: String(reply['verdict']), failures, items, restsOn: report['rests_on'], raw: reply };
}

function ceilingFor(cls: string, rate: number, ns: number): number {
  const cpu = FRAME_CPU_NS[cls];
  if (cpu === null || cpu === undefined) return FUEL_CAP;
  return Math.min(FUEL_CAP, Math.floor(cpu * 0.75 / Math.ceil(rate / 60) / ns));
}

export function capProblems(table: Table): string[] {
  const out: string[] = [];
  for (const rate of RATES) {
    for (const cls of CLASSES) {
      for (const host of HOSTS) {
        const v = table[String(rate)]?.[cls]?.[host];
        if (v === undefined || !Number.isSafeInteger(v)) out.push(`${rate} Hz ${cls} ${host}: the table holds no whole number (${String(v)})`);
        else if (v > FUEL_CAP) out.push(`${rate} Hz ${cls} ${host}: ${v} is above the fuel budget's cap of ${FUEL_CAP}`);
      }
    }
  }
  return out;
}

const shortNs = (x: number): number => Number(x.toFixed(4));
export function largestProblems(table: Table, readings: readonly Reading[]): string[] {
  const out: string[] = [];
  for (const rate of RATES) {
    for (const cls of CLASSES) {
      for (const host of HOSTS) {
        const got = table[String(rate)]?.[cls]?.[host];
        const largest = readings.reduce((a, b) => (b[host] > a[host] ? b : a));
        const want = ceilingFor(cls, rate, largest[host]);
        if (got !== undefined && Number.isSafeInteger(got) && Math.abs(got - want) <= 1) continue;
        const mean = readings.reduce((s, r) => s + r[host], 0) / readings.length;
        const candidates: [string, number][] = [
          ...readings.map((r, i): [string, number] => [`reading ${i + 1} of ${readings.length}${i === 0 ? ', the first' : ''}, ${r[host]} ns per fuel unit (${r.model})`, r[host]]),
          [`the readings' mean, ${shortNs(mean)} ns per fuel unit`, mean],
        ];
        const used = got === undefined ? undefined : candidates.find(([, ns]) => Math.abs(ceilingFor(cls, rate, ns) - got) <= 1)?.[0];
        const said = got === undefined || !Number.isSafeInteger(got) ? `no whole number (${String(got)})`
          : `${got}, which divides by ${used ?? `none of the readings or their mean (about ${shortNs((FRAME_CPU_NS[cls] ?? 0) * 0.75 / Math.ceil(rate / 60) / got)} ns per fuel unit)`}`;
        out.push(`${rate} Hz ${cls} ${host}: ${said}; the ceiling divides by the largest reading, ${largest[host]} ns per fuel unit (${largest.model}), for ${want}`);
      }
    }
  }
  return out;
}

export function restsOnProblems(named: Json | undefined, readings: readonly Reading[], what: string): string[] {
  if (!Array.isArray(named) || !named.every((m) => typeof m === 'string')) return [`${what} names no list of the Macs its ceilings rest on (rests_on: ${brief(named, 200)})`];
  const out: string[] = [];
  const held = readings.map((r) => r.model);
  for (const m of named as string[]) if (!held.includes(m)) out.push(`${what} names ${m}, whose reading the record lacks`);
  for (const m of held) if (!(named as string[]).includes(m)) out.push(`${what} doesn't name ${m}, whose reading the record holds`);
  if (new Set(named).size !== named.length) out.push(`${what} names a Mac twice: ${brief(named, 200)}`);
  return out;
}
