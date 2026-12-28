import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, expect } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const CRITERION = '#546.dc7898bc';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };
export const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const brief = (v: unknown, n = 600): string => (JSON.stringify(v) ?? String(v)).slice(0, n);

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}; this is not a pass`); };
export const inconclusive = (why: string): never => { throw Error(`INCONCLUSIVE: ${why}; this is not a pass`); };
export function expectNoProblems(problems: readonly string[], what: string): void {
  expect(problems, `${what}: ${problems.length} ${problems.length === 1 ? 'problem' : 'problems'}\n  ${problems.slice(0, 20).join('\n  ')}\n`).toEqual([]);
}
export function expectFirstProblemNaming(problems: readonly string[], name: string, what: string): void {
  expect(problems.length, `${what}: the judge that passes the work must fail this wrong table, and it found nothing`).toBeGreaterThan(0);
  expect(problems[0], `${what}: the judge's first finding names ${name}`).toContain(name);
}

const suppliedBinDir = process.env['DEEP_BIN_DIR'];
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
function debugBinary(name: 'deep-logic' | 'deep-show'): string {
  if (suppliedBinDir !== undefined) return executable(join(resolve(suppliedBinDir), name), 'DEEP_BIN_DIR');
  if (!built) {
    const args = ['build', '--locked', '--bin', 'deep-logic', '--bin', 'deep-show'];
    const run = spawnSync('cargo', args, { cwd: REPO, env: cargoEnv(), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (run.error || run.status !== 0) blocked(`cargo ${args.join(' ')} failed: ${run.error?.message ?? run.stderr.slice(-3000)}`);
    built = true;
  }
  return executable(join(REPO, 'target', 'debug', name), 'target/debug');
}
export const logicDebug = (): string => debugBinary('deep-logic');
export const showDebug = (): string => debugBinary('deep-show');
const FIRST_BUILD_LIMIT_MS = 90 * 60_000;
export function prebuild(): void {
  beforeAll(() => { try { logicDebug(); showDebug(); } catch {} }, FIRST_BUILD_LIMIT_MS);
}

export const RUN_LIMIT_MS = 8 * 60_000;
function answersOf(bin: string, args: string[], lines: JsonObject[], what: string): JsonObject[] {
  const ran = spawnSync(bin, args, { cwd: REPO, input: `${lines.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: RUN_LIMIT_MS, killSignal: 'SIGKILL' });
  const code = (ran.error as NodeJS.ErrnoException | undefined)?.code;
  if (ran.error && code !== 'ETIMEDOUT' && code !== 'EPIPE') blocked(`${what} couldn't run: ${ran.error.message}`);
  const stdout = ran.stdout ?? '';
  const replies = stdout.split('\n').filter((l) => l !== '').map((l): Json => { try { return JSON.parse(l) as Json; } catch { return l; } });
  if (code === 'ETIMEDOUT') inconclusive(`${what} didn't end within ${Math.round(RUN_LIMIT_MS / 1000)} s and was stopped; it had answered ${replies.length} of ${lines.length} lines`);
  expect(ran.status, `${what} exits 0 (${ran.signal ?? 'no signal'}); its last output: ${stdout.slice(-600)}; stderr: ${(ran.stderr ?? '').slice(-1500)}`).toBe(0);
  expect(replies.length, `${what} answers each line once`).toBe(lines.length);
  return replies.map((r, i) => {
    expect(isObject(r), `${what}: reply ${i} is a JSON object, got ${brief(r)}`).toBe(true);
    return r as JsonObject;
  });
}
export const logicAnswers = (calls: JsonObject[]): JsonObject[] => answersOf(logicDebug(), [], calls, 'deep-logic');

const SHOW_SESSION = 'sess-546';
const SHOW_DOC = '01JB87D0000000000000000546';
export function deepKindsAnswers(calls: JsonObject[], planted?: string): JsonObject[] {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-546-evidence-'));
  try {
    const line: JsonObject = {
      evidence,
      sessions: { [SHOW_SESSION]: { thread: 'thread-546', name: 'step ceilings', process: { pid: 4600, start: 1000 } } },
      processes: [{ pid: 1, ppid: 0, start: 0 }],
      panels: { p1: { rect: [0, 0, 800, 600] } },
      docs: { [SHOW_DOC]: { panel: 'p1' } },
      calls,
    };
    const args = ['run', ...(planted ? ['--planted', planted] : [])];
    const what = ['deep-show', ...args].join(' ');
    const [out] = answersOf(showDebug(), args, [line], what);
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

export const FUEL_CAP = 10_000_000;
export const RATES = [30, 60, 120] as const;
export const HOSTS = ['app', 'web'] as const;
export type Host = (typeof HOSTS)[number];
export const FRAME_CPU_MS: Record<string, number | null> = { core_view: 2, data_view: 2, figure: 4, work_product: 4, showpiece: 4, export: null };
export type NsPerFuel = Record<Host, number>;

export function nsPerFuelOf(about: JsonObject): NsPerFuel {
  const ns = isObject(about['ns_per_fuel']) ? about['ns_per_fuel'] : {};
  const out = { app: ns['app'], web: ns['web'] };
  for (const host of HOSTS) expect(typeof out[host] === 'number' && (out[host] as number) > 0, `deep-logic's about gives the ${host}'s ns per fuel unit the logic module measured on the reference Mac: ${brief(about)}`).toBe(true);
  return out as NsPerFuel;
}
export function uncappedCeiling(frameCpuMs: number | null, hz: number, nsPerFuel: number): number {
  if (frameCpuMs === null) return Infinity;
  return Math.floor(frameCpuMs * 1e6 * 0.75 / Math.ceil(hz / 60) / nsPerFuel);
}
export const cappedCeiling = (uncapped: number): number => Math.min(uncapped, FUEL_CAP);

export type Table = Record<string, Record<string, Record<string, unknown>>>;
export function tableOf(reply: JsonObject): Table {
  expect(isObject(reply['step_ceilings']), `deep_kinds op step_ceilings returns the step ceilings: ${brief(reply)}`).toBe(true);
  return reply['step_ceilings'] as unknown as Table;
}
export const published = (table: Table, hz: number, cls: string, host: Host): unknown => table[String(hz)]?.[cls]?.[host];

export function tableProblems(table: Table, ns: NsPerFuel): string[] {
  const out: string[] = [];
  for (const hz of RATES) {
    const atRate = table[String(hz)];
    if (!isObject(atRate)) { out.push(`${hz} Hz: deep_kinds publishes no step ceilings at ${hz} Hz: ${brief(table)}`); continue; }
    for (const cls of Object.keys(atRate)) if (!(cls in FRAME_CPU_MS)) out.push(`${hz} Hz ${cls}: deep_kinds publishes a class the budget class table doesn't hold`);
    for (const [cls, ms] of Object.entries(FRAME_CPU_MS)) {
      for (const host of HOSTS) {
        const want = cappedCeiling(uncappedCeiling(ms, hz, ns[host]));
        const got = published(table, hz, cls, host);
        if (got !== want) out.push(`${hz} Hz ${cls} ${host}: deep_kinds publishes ${brief(got ?? null)}, not ⌊frame CPU ${ms ?? 'none'} ms × 3/4 ÷ ⌈${hz} ÷ 60⌉ ÷ ${ns[host]} ns per fuel unit⌋ held to the cap of ${FUEL_CAP}, ${want}`);
      }
    }
  }
  for (const [cls, ms] of Object.entries(FRAME_CPU_MS)) {
    for (const hz of RATES) {
      const [app, web] = [published(table, hz, cls, 'app'), published(table, hz, cls, 'web')];
      if (uncappedCeiling(ms, hz, ns.web) < FUEL_CAP && !(typeof app === 'number' && typeof web === 'number' && web < app)) out.push(`${hz} Hz ${cls}: the web's ceiling ${brief(web ?? null)} isn't below the app's ${brief(app ?? null)}`);
    }
    for (const host of HOSTS) {
      const raw = (hz: number): number => uncappedCeiling(ms, hz, ns[host]);
      const [at30, at60, at120] = RATES.map((hz) => published(table, hz, cls, host));
      if (raw(30) < FUEL_CAP && raw(60) < FUEL_CAP && at30 !== at60) out.push(`${cls} ${host}: 30 Hz's ceiling ${brief(at30 ?? null)} isn't 60 Hz's ${brief(at60 ?? null)}`);
      if (raw(60) < FUEL_CAP && raw(120) < FUEL_CAP && !(typeof at60 === 'number' && typeof at120 === 'number' && Math.abs(at120 - at60 / 2) <= 1)) out.push(`${cls} ${host}: 120 Hz's ceiling ${brief(at120 ?? null)} isn't half of 60 Hz's ${brief(at60 ?? null)} within one fuel unit`);
    }
  }
  return out;
}

export const WRITES_AT = 1024;
export const FUEL_A_TURN = 14;
const uleb = (value: number): number[] => {
  const out: number[] = [];
  let n = value;
  do {
    const low = n & 0x7f;
    n = Math.floor(n / 128);
    out.push(n > 0 ? low | 0x80 : low);
  } while (n > 0);
  return out;
};
const sleb32 = (value: number): number[] => {
  const out: number[] = [];
  let n = value | 0;
  for (;;) {
    const low = n & 0x7f;
    n >>= 7;
    const done = (n === 0 && (low & 0x40) === 0) || (n === -1 && (low & 0x40) !== 0);
    out.push(done ? low : low | 0x80);
    if (done) return out;
  }
};
const vec = (items: number[][]): number[] => [...uleb(items.length), ...items.flat()];
const nameOf = (s: string): number[] => [...uleb(s.length), ...Buffer.from(s, 'utf8')];
const section = (id: number, body: number[]): number[] => [id, ...uleb(body.length), ...body];
const i32Const = (v: number): number[] => [0x41, ...sleb32(v)];

export interface Program { bytes: Buffer; b64: string; sha: string; firstTurns: number; moreTurnsAStep: number }
export function rampProgram(firstFuel: number, lastFuel: number, steps: number): Program {
  const firstTurns = Math.round(firstFuel / FUEL_A_TURN);
  const moreTurnsAStep = Math.round((lastFuel - firstFuel) / FUEL_A_TURN / (steps - 1));
  const I32 = 0x7f;
  const I64 = 0x7e;
  const step = [
    ...vec([[2, I32]]),
    ...i32Const(firstTurns), 0x20, 0, 0xa7, ...i32Const(moreTurnsAStep), 0x6c, 0x6a, 0x21, 1,
    ...i32Const(1), 0x21, 2,
    0x02, 0x40, 0x03, 0x40,
    0x20, 1, 0x45, 0x0d, 1,
    0x20, 2, ...i32Const(1664525), 0x6c, ...i32Const(1013904223), 0x6a, 0x21, 2,
    0x20, 1, ...i32Const(1), 0x6b, 0x21, 1,
    0x0c, 0,
    0x0b, 0x0b,
    ...i32Const(WRITES_AT), 0x20, 2, 0xb8, 0x39, 3, 0,
    0x0b,
  ];
  const init = [...vec([]), 0x0b];
  const bytes = Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, ...vec([[I64]]), ...vec([])]])),
    ...section(3, vec([[0], [0]])),
    ...section(5, vec([[0x01, 1, 1]])),
    ...section(6, vec([[I32, 0x00, ...i32Const(0), 0x0b], [I32, 0x00, ...i32Const(WRITES_AT), 0x0b]])),
    ...section(7, vec([[...nameOf('memory'), 0x02, 0], [...nameOf('reads_at'), 0x03, 0], [...nameOf('writes_at'), 0x03, 1], [...nameOf('init'), 0x00, 0], [...nameOf('step'), 0x00, 1]])),
    ...section(10, vec([[...uleb(init.length), ...init], [...uleb(step.length), ...step]])),
  ]);
  expect(WebAssembly.validate(Uint8Array.from(bytes)), 'the ramp program is valid WebAssembly').toBe(true);
  return { bytes, b64: bytes.toString('base64'), sha: createHash('sha256').update(bytes).digest('hex'), firstTurns, moreTurnsAStep };
}

export const ITEM = 'ramp';
export function rampPiece(program: Program, cls: string, stepRate: number): JsonObject {
  return {
    seed: 546,
    class: cls,
    assets: { [program.sha]: program.b64 },
    items: {
      [ITEM]: {
        kind: 'logic@1',
        params: { program: program.sha, step_rate: stepRate, writes: { progress: { type: 'f64', count: 1, interpolate: 'linear' } }, budget: { fuel: FUEL_CAP } },
      },
    },
  };
}
export const bakeCall = (piece: JsonObject, steps: number): JsonObject => ({ call: 'bake', piece, track: [], steps });
export const budgetCall = (piece: JsonObject, steps: number, on: readonly Host[]): JsonObject => ({ call: 'budget', piece, track: [], steps, fuel_share: 1, on: [...on] });

export function stepFuelsOf(bake: JsonObject, steps: number, what: string): number[] {
  expect(bake['ok'], `${what} bakes: ${brief(bake)}`).toBe(true);
  expect(Array.isArray(bake['traps']) ? bake['traps'] : [], `${what}: no step traps`).toEqual([]);
  const fuels = new Map<number, unknown>();
  for (const record of Array.isArray(bake['steps']) ? bake['steps'] : []) {
    if (isObject(record) && isObject(record['items']) && isObject(record['items'][ITEM])) fuels.set(Number(record['step']), record['items'][ITEM]['fuel']);
  }
  return Array.from({ length: steps }, (_, k) => {
    const fuel = fuels.get(k);
    expect(Number.isSafeInteger(fuel) && (fuel as number) > 0, `${what}, step ${k}: the bake records the step's fuel, got ${brief(fuel ?? null)}`).toBe(true);
    return fuel as number;
  });
}

export interface CeilingFailure { step: number; host: string; ceiling: unknown }
export function ceilingFailuresOf(reply: JsonObject, what: string): CeilingFailure[] {
  expect(reply['ok'], `${what} answers: ${brief(reply)}`).toBe(true);
  return (Array.isArray(reply['failures']) ? reply['failures'] : []).filter(isObject).filter((f) => f['rule'] === 'ceiling')
    .map((f) => {
      expect(f['item'], `${what}: a ceiling failure names the item: ${brief(f)}`).toBe(ITEM);
      return { step: Number(f['step']), host: String(f['host']), ceiling: f['ceiling'] };
    });
}

export function budgetProblems(fuels: readonly number[], failures: readonly CeilingFailure[], held: Partial<Record<Host, number>>, what: string): string[] {
  const out: string[] = [];
  const key = (host: string, step: number): string => `${host} step ${step}`;
  for (const [host, ceiling] of Object.entries(held) as [Host, number][]) {
    if (!fuels.some((f) => f <= ceiling) || !fuels.some((f) => f > ceiling)) out.push(`${what} on ${host}: the steps' fuel ${brief(fuels)} doesn't lie both under and over the ceiling ${ceiling}, so it proves nothing`);
    const want = fuels.flatMap((f, k) => (f > ceiling ? [key(host, k)] : []));
    const got = failures.filter((f) => f.host === host).map((f) => key(host, f.step));
    const missed = want.filter((w) => !got.includes(w));
    const extra = got.filter((g) => !want.includes(g));
    if (missed.length || extra.length) out.push(`${what} on ${host}: logic.budget fails ${got.join(', ') || 'no step'}, and the steps over the ceiling ${ceiling} are ${want.join(', ') || 'none'} (missed: ${missed.join(', ') || 'none'}; extra: ${extra.join(', ') || 'none'})`);
    for (const f of failures.filter((x) => x.host === host && x.ceiling !== ceiling)) out.push(`${what} on ${host}, step ${f.step}: the failure names the ceiling ${brief(f.ceiling)}, not ${ceiling}`);
  }
  for (const f of failures.filter((x) => !(x.host in held))) out.push(`${what}: logic.budget fails step ${f.step} on ${f.host}, a host the piece wasn't checked on`);
  return out;
}
