import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { accessSync, constants, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');

export const FUEL_CAP = 10_000_000;
export const FLICKS = 705_600_000;
export const stepFlicks = (hz: number): number => FLICKS / hz;
export const CLASSES = ['core_view', 'data_view', 'figure', 'work_product', 'showpiece', 'export'] as const;
export const FRAME_CPU_NS: Record<string, number | null> = {
  core_view: 2_000_000, data_view: 2_000_000, figure: 4_000_000, work_product: 4_000_000, showpiece: 4_000_000, export: null,
};
export const RATES = [30, 60, 120] as const;
export const HOSTS = ['app', 'web'] as const;
export type Host = (typeof HOSTS)[number];

export const APP_120_4MS = 7_614_213;
export const WEB_120_4MS = 7_537_688;
export const APP_60_2MS = 7_614_213;
export const WEB_60_2MS = 7_537_688;
export const APP_120_2MS = 3_807_106;
export const WEB_120_2MS = 3_768_844;

export const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const sha256 = (bytes: Buffer | string): string => createHash('sha256').update(bytes).digest('hex');
export const brief = (v: unknown, n = 900): string => (JSON.stringify(v) ?? String(v)).slice(0, n);
export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}; this is not a pass`); };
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

export function expectNoProblems(problems: readonly string[], what: string): void {
  expect(problems, `${what}:\n  ${problems.slice(0, 20).join('\n  ')}\n`).toEqual([]);
}
export function expectProblemNaming(problems: readonly string[], names: readonly string[], what: string): void {
  expect(problems.length, `${what}: the judge that passes the work must fail this wrong one, and found nothing`).toBeGreaterThan(0);
  expect(problems.some((p) => names.every((n) => p.includes(n))), `${what}: a finding names ${names.join(' and ')}; the findings were:\n  ${problems.join('\n  ')}`).toBe(true);
}

export const ceilingByFormula = (cls: string, hz: number, nsPerFuel: number): number => {
  const cpu = FRAME_CPU_NS[cls];
  if (cpu === null || cpu === undefined) return FUEL_CAP;
  return Math.min(FUEL_CAP, Math.floor((cpu * 0.75) / Math.ceil(hz / 60) / nsPerFuel));
};

function binary(name: 'deep-logic' | 'deep-show'): string {
  const dir = process.env['DEEP_BIN_DIR'] ? resolve(process.env['DEEP_BIN_DIR']) : join(REPO, 'target', 'debug');
  const path = join(dir, name);
  try { accessSync(path, constants.X_OK); } catch { blocked(`${path} is missing; build it first: cargo build --locked --bin deep-logic --bin deep-show`); }
  return path;
}

// deadline: one process's calls; it only turns a hung process into a failure
const RUN_MS = 10 * 60_000;
// deadline: one test's calls together; it only turns a hang into a failure
export const TEST_MS = 14 * 60_000;

function answersOf(bin: string, args: string[], lines: JsonObject[], what: string): JsonObject[] {
  const ran = spawnSync(bin, args, { cwd: REPO, input: `${lines.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 2048 * 1024 * 1024, timeout: RUN_MS, killSignal: 'SIGKILL' });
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

export function logicAnswers(calls: JsonObject[], args: string[] = []): JsonObject[] {
  return answersOf(binary('deep-logic'), args, calls, ['deep-logic', ...args].join(' '));
}

export function showAnswers(calls: JsonObject[], args: string[] = []): JsonObject[] {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-5364-evidence-'));
  try {
    const what = ['deep-show run', ...args].join(' ');
    const [out] = answersOf(binary('deep-show'), ['run', ...args], [{ evidence, calls }], what);
    expect(out!['ok'], `${what} took the scenario: ${brief(out)}`).toBe(true);
    const replies = Array.isArray(out!['replies']) ? out!['replies'] : [];
    expect(replies.length, `${what} answers each call once: ${brief(out)}`).toBe(calls.length);
    return replies.map((r, i) => {
      expect(isObject(r), `${what}: reply ${i} is a JSON object, got ${brief(r)}`).toBe(true);
      return r as JsonObject;
    });
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

export type Table = Record<string, Record<string, Record<string, number>>>;
export function stepCeilings(args: string[] = []): Table {
  const [reply] = showAnswers([{ call: 'deep_kinds', op: 'step_ceilings' }], args);
  const t = reply!['step_ceilings'];
  expect(isObject(t), `deep_kinds step_ceilings answers a table: ${brief(reply)}`).toBe(true);
  const table: Table = {};
  for (const [rate, classes] of Object.entries(t as JsonObject)) {
    table[rate] = {};
    for (const [cls, hosts] of Object.entries(isObject(classes) ? classes : {})) {
      table[rate]![cls] = Object.fromEntries(Object.entries(isObject(hosts) ? hosts : {}).map(([h, v]) => [h, typeof v === 'number' ? v : Number.NaN]));
    }
  }
  return table;
}

export function nsPerFuel(): Record<Host, number> {
  const [about] = logicAnswers([{ call: 'about' }]);
  const ns = about!['ns_per_fuel'];
  expect(isObject(ns) && typeof ns['app'] === 'number' && typeof ns['web'] === 'number', `deep-logic's about names its ns per fuel unit for app and web: ${brief(about)}`).toBe(true);
  return { app: (ns as JsonObject)['app'] as number, web: (ns as JsonObject)['web'] as number };
}

const uleb = (n: number): number[] => { const o: number[] = []; do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; o.push(b); } while (n); return o; };
const sleb = (n: number): number[] => {
  const o: number[] = [];
  for (;;) { const b = n & 0x7f; n >>= 7; if ((n === 0 && !(b & 0x40)) || (n === -1 && (b & 0x40))) { o.push(b); return o; } o.push(b | 0x80); }
};
const name = (s: string): number[] => [...uleb(s.length), ...Buffer.from(s, 'latin1')];
const section = (id: number, content: number[]): number[] => [id, ...uleb(content.length), ...content];
const vec = (items: number[][]): number[] => [...uleb(items.length), ...items.flat()];
const body = (i32Locals: number, code: number[]): number[] => {
  const b = [...(i32Locals ? [0x01, ...uleb(i32Locals), 0x7f] : [0x00]), ...code, 0x0b];
  return [...uleb(b.length), ...b];
};
const op = {
  i32: (n: number): number[] => [0x41, ...sleb(n)],
  i64: (n: number): number[] => [0x42, ...sleb(n)],
  get: (i: number): number[] => [0x20, ...uleb(i)],
  set: (i: number): number[] => [0x21, ...uleb(i)],
  i32load: [0x28, 0x02, 0x00], i32store: [0x36, 0x02, 0x00],
  add: [0x6a], sub: [0x6b], shl: [0x74], eqz: [0x45], ltu64: [0x54], wrap: [0xa7],
  ifVoid: [0x04, 0x40], block: [0x02, 0x40], loop: [0x03, 0x40], end: [0x0b],
  br: (d: number): number[] => [0x0c, d], brIf: (d: number): number[] => [0x0d, d],
};

export interface Program { bytes: Buffer; b64: string; sha: string }
export const programOf = (bytes: Buffer): Program => ({ bytes, b64: bytes.toString('base64'), sha: sha256(bytes) });

const WRITES_AT = 1024;
const COUNTS_AT = 4096;

function loopOver(counts: number, at: number, params: number, store: boolean): number[] {
  const n = params;
  const acc = params + 1;
  return [
    ...op.get(0), ...op.i64(counts), ...op.ltu64, ...op.ifVoid,
    ...op.i32(at), ...op.get(0), ...op.wrap, ...op.i32(2), ...op.shl, ...op.add, ...op.i32load, ...op.set(n),
    ...op.end,
    ...op.block, ...op.loop,
    ...op.get(n), ...op.eqz, ...op.brIf(1),
    ...op.get(acc), ...op.get(n), ...op.add, ...op.set(acc),
    ...op.get(n), ...op.i32(1), ...op.sub, ...op.set(n),
    ...op.br(0),
    ...op.end, ...op.end,
    ...(store ? [...op.i32(WRITES_AT), ...op.get(acc), ...op.i32store] : []),
  ];
}

export interface Loops { step: readonly number[]; block?: readonly number[]; join?: readonly number[] }

export function loops(counts: Loops): Program {
  const steps = counts.step.length;
  const lists = [counts.step, counts.block ?? [], counts.join ?? []];
  const data = Buffer.alloc(4 * steps * 3);
  lists.forEach((list, f) => list.forEach((n, k) => data.writeUInt32LE(n, 4 * (f * steps + k))));
  const parallel = counts.block !== undefined;
  const at = (f: number): number => COUNTS_AT + 4 * steps * f;
  const types = [[0x60, 0x01, 0x7e, 0x00], [0x60, 0x02, 0x7e, 0x7f, 0x00]];
  const funcs = parallel ? [[0x00], [0x00], [0x01], [0x00]] : [[0x00], [0x00]];
  const exports = [[...name('memory'), 0x02, 0x00], [...name('reads_at'), 0x03, 0x00], [...name('writes_at'), 0x03, 0x01], [...name('init'), 0x00, 0x00], [...name('step'), 0x00, 0x01]];
  const bodies = [body(0, []), body(2, loopOver(steps, at(0), 1, true))];
  if (parallel) {
    exports.push([...name('block'), 0x00, 0x02], [...name('join'), 0x00, 0x03]);
    bodies.push(body(2, loopOver(steps, at(1), 2, false)), body(2, loopOver(steps, at(2), 1, false)));
  }
  const bytes = Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec(types)),
    ...section(3, vec(funcs)),
    ...section(5, vec([[0x01, 0x01, 0x01]])),
    ...section(6, vec([[0x7f, 0x00, ...op.i32(0), 0x0b], [0x7f, 0x00, ...op.i32(WRITES_AT), 0x0b]])),
    ...section(7, vec(exports)),
    ...section(10, vec(bodies)),
    ...section(11, vec([[0x00, ...op.i32(COUNTS_AT), 0x0b, ...uleb(data.length), ...data]])),
  ]);
  if (!WebAssembly.validate(bytes)) throw Error(`this suite's encoder wrote an invalid module for ${JSON.stringify(counts)}`);
  return programOf(bytes);
}

export const loopParams = (hz: number, fuel = FUEL_CAP): JsonObject => ({ step_rate: hz, writes: { acc: { type: 'i32' } }, budget: { fuel } });

export function pieceOf(items: Record<string, { program: Program; params: JsonObject }>, piece: { seed: number; class: string; controls?: JsonObject }, more: Record<string, Program> = {}): JsonObject {
  const assets: JsonObject = {};
  const out: JsonObject = {};
  for (const [id, { program, params }] of Object.entries(items)) {
    assets[program.sha] = program.b64;
    out[id] = { kind: 'logic@1', params: { ...params, program: program.sha } };
  }
  for (const p of Object.values(more)) assets[p.sha] = p.b64;
  return { seed: piece.seed, class: piece.class, ...(piece.controls ? { controls: piece.controls } : {}), assets, items: out };
}

export interface StepRow { step: number; fuel: number; blocks: number[] | null; arrays: Record<string, Json> }
export function bakeRows(reply: JsonObject, item: string, what: string): StepRow[] {
  expect(reply['ok'], `${what} bakes: ${brief(reply)}`).toBe(true);
  expect(reply['traps'], `${what} traps nothing`).toEqual([]);
  const rows: StepRow[] = [];
  for (const s of Array.isArray(reply['steps']) ? reply['steps'] : []) {
    if (!isObject(s) || typeof s['step'] !== 'number' || !isObject(s['items'])) continue;
    const row = s['items'][item];
    if (!isObject(row)) continue;
    const blocks = Array.isArray(row['blocks']) ? (row['blocks'] as Json[]).map(Number) : null;
    rows.push({ step: s['step'], fuel: Number(row['fuel']), blocks, arrays: isObject(s['arrays']) ? s['arrays'] : {} });
  }
  return rows.sort((a, b) => a.step - b.step);
}

export function fuelPerLoop(): { perLoop: number; base: number } {
  const piece = pieceOf({ line: { program: loops({ step: [0, 1_000, 101_000] }), params: loopParams(60) } }, { seed: 5364, class: 'figure' });
  const [reply] = logicAnswers([{ call: 'bake', piece, track: [], steps: 3 }]);
  const rows = bakeRows(reply!, 'line', 'the calibration bake');
  const [f0, f1, f2] = [0, 1, 2].map((k) => rows.find((r) => r.step === k)?.fuel ?? Number.NaN) as [number, number, number];
  const perLoop = (f2 - f1) / 100_000;
  expect(perLoop > 0 && Number.isInteger(perLoop) && f1 - f0 === 1_000 * perLoop, `a loop's fuel is linear in its count (fuel ${f0}, ${f1}, ${f2})`).toBe(true);
  return { perLoop, base: f0 };
}
export const countFor = (fuel: number, cal: { perLoop: number; base: number }): number => Math.max(0, Math.round((fuel - cal.base) / cal.perLoop));

export interface Failure { rule: string; item: Json; step: Json; host: Json; fuel: Json; ceiling: Json }
export interface Budget { verdict: string; failures: Failure[]; blocked: JsonObject[]; items: Record<string, JsonObject>; raw: JsonObject }
export const budgetCall = (piece: JsonObject, steps: number, on: Host[], track: Json[] = []): JsonObject => ({ call: 'budget', piece, track, steps, fuel_share: 1, on });
export function budgetOf(reply: JsonObject, what: string): Budget {
  expect(reply['ok'], `${what} ran: ${brief(reply)}`).toBe(true);
  expect(reply['kind'], `${what} is logic.budget`).toBe('logic.budget');
  const failures = (Array.isArray(reply['failures']) ? reply['failures'] : []).filter(isObject).map((f): Failure => ({
    rule: String(f['rule']), item: f['item'] ?? null, step: f['step'] ?? null, host: f['host'] ?? null, fuel: f['fuel'] ?? null, ceiling: f['ceiling'] ?? null,
  }));
  const report = isObject(reply['report']) ? reply['report'] : {};
  const items = Object.fromEntries(Object.entries(isObject(report['items']) ? report['items'] : {}).map(([id, v]) => [id, isObject(v) ? v : {}]));
  const blockedList = (Array.isArray(reply['blocked']) ? reply['blocked'] : []).filter(isObject);
  return { verdict: String(reply['verdict']), failures, blocked: blockedList, items, raw: reply };
}
export const ceilingFailures = (b: Budget): Omit<Failure, 'rule'>[] =>
  b.failures.filter((f) => f.rule === 'ceiling').map(({ item, step, host, fuel, ceiling }) => ({ item, step, host, fuel, ceiling }));
