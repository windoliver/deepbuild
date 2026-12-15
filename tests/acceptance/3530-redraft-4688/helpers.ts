import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { expect, type TestContext } from 'vitest';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };

export const REPO = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
export const LOGIC_BIN = join(TARGET, 'release', process.platform === 'win32' ? 'deep-logic.exe' : 'deep-logic');
export const RECORD_FILE = join(REPO, 'crates', 'deep-logic', 'metering.json');

export const BUILD_MS = 15 * 60_000;
export const TEST_MS = 4 * 60_000;
const CALL_MS = 120_000;
const PAGE_MS = 180_000;

export const RUNS = 6;
export const FLOOR_MS = 300;
export const FRAMES = 120;
export const LEAST_CALLS = 3;
export const LEAST_PAIRS = 3;

export const STORES = 64;
export const BODY = 203;
export const ITER = 23_600;
export const FUEL_BUDGET = 10_000_000;

const os = createRequire(import.meta.url)('node:os') as { cpus: () => unknown[]; loadavg: () => number[] };
export const CORES = os.cpus().length;
export const PLANTED_LOAD = CORES * 2 + 2;
os.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();
export const loadNow = (): number => os.loadavg()[0] ?? Number.NaN;

export interface Load { start: number; end: number }
export interface Verdict { status: string; reason?: string; margin?: number }
export interface Bench {
  fingerprint(): Record<string, unknown>;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[]; idle: (number | null)[] }): Verdict;
}
let loaded: Bench | undefined;
export async function bench(): Promise<Bench> {
  loaded ??= (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;
  return loaded;
}

export interface Run { value: number; idle: number | null; load: Load; count: number; wallMs: number }

export const show = (v: unknown, max = 600): string => { const s = JSON.stringify(v) ?? String(v); return s.length > max ? `${s.slice(0, max)}…` : s; };
export const isObject = (v: Json | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export function obj(v: Json | undefined, what: string): JsonObject {
  if (!isObject(v)) throw Error(`${what} is not an object: ${show(v)}`);
  return v;
}
export function arr(v: Json | undefined, what: string): Json[] {
  if (!Array.isArray(v)) throw Error(`${what} is not a list: ${show(v)}`);
  return v;
}
export function num(v: Json | undefined, what: string): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw Error(`${what} is not a number: ${show(v)}`);
  return v;
}
export function str(v: Json | undefined, what: string): string {
  if (typeof v !== 'string') throw Error(`${what} is not a string: ${show(v)}`);
  return v;
}
export const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? Number.NaN;

export function buildRelease(): void {
  const run = spawnSync('cargo', ['build', '--locked', '--release', '-p', 'deep-logic', '--bin', 'deep-logic'], {
    cwd: REPO, env: { ...process.env, RUSTC_WRAPPER: '' }, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024,
    // deadline: a cold release build of deep-logic with wasmtime and cranelift; the folder stays under its 20-minute lane cap
    timeout: BUILD_MS,
  });
  if (run.status !== 0 || !existsSync(LOGIC_BIN)) throw Error(`BLOCKED: cargo build --locked --release -p deep-logic --bin deep-logic exited ${run.status ?? run.error?.message}: ${(run.stderr ?? '').slice(-3000)}`);
}

interface Waiter { resolve: (v: JsonObject) => void; reject: (e: Error) => void }
export class LogicProcess {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly waiting: Waiter[] = [];
  private stderr = '';
  private exited: string | null = null;

  constructor() {
    this.child = spawn(LOGIC_BIN, []);
    createInterface({ input: this.child.stdout }).on('line', (line) => {
      const w = this.waiting.shift();
      if (!w) return;
      try { w.resolve(obj(JSON.parse(line) as Json, 'deep-logic reply')); } catch (e) { w.reject(e as Error); }
    });
    this.child.stderr.on('data', (c: Buffer) => { this.stderr = (this.stderr + c.toString('utf8')).slice(-4000); });
    this.child.on('exit', (code, signal) => {
      this.exited = `deep-logic exited ${code ?? signal}: ${this.stderr}`;
      for (const w of this.waiting.splice(0)) w.reject(Error(this.exited));
    });
  }

  call(line: JsonObject): Promise<JsonObject> {
    if (this.exited) return Promise.reject(Error(this.exited));
    return new Promise((res, rej) => {
      // deadline: one deep-logic call, at most a metering reading or a heavy frame, answers well within two minutes
      const timer = setTimeout(() => rej(Error(`deep-logic gave no reply to ${show(line, 200)}`)), CALL_MS);
      this.waiting.push({ resolve: (v) => { clearTimeout(timer); res(v); }, reject: (e) => { clearTimeout(timer); rej(e); } });
      this.child.stdin.write(`${JSON.stringify(line)}\n`);
    });
  }

  stop(): void {
    if (this.exited === null) this.child.kill('SIGKILL');
  }
}

const uleb = (value: number): number[] => {
  const out: number[] = [];
  let n = value;
  do {
    let b = n & 0x7f;
    n = Math.floor(n / 128);
    if (n) b |= 0x80;
    out.push(b);
  } while (n);
  return out;
};
const sleb = (value: number): number[] => {
  const out: number[] = [];
  let n = value | 0;
  for (;;) {
    const b = n & 0x7f;
    n >>= 7;
    if ((n === 0 && (b & 0x40) === 0) || (n === -1 && (b & 0x40) !== 0)) { out.push(b); return out; }
    out.push(b | 0x80);
  }
};
const section = (id: number, content: number[]): number[] => [id, ...uleb(content.length), ...content];
const name = (s: string): number[] => [...uleb(Buffer.byteLength(s)), ...Buffer.from(s, 'utf8')];

export function writesProgram(iterations: number): Buffer {
  const loop: number[] = [];
  for (let k = 0; k < STORES; k++) loop.push(0x20, 2, 0x20, 1, 0x36, 2, ...uleb(8 * k));
  loop.push(0x20, 2, 0x41, ...sleb(512), 0x6a, 0x41, ...sleb(0x1ffe00), 0x71, 0x21, 2);
  loop.push(0x20, 1, 0x41, ...sleb(1), 0x6b, 0x22, 1, 0x0d, 0);
  const step = [1, 2, 0x7f, 0x41, ...sleb(iterations), 0x21, 1, 0x03, 0x40, ...loop, 0x0b, 0x0b];
  const init = [0, 0x0b];
  const exported = (n: string, kind: number, index: number): number[] => [...name(n), kind, index];
  return Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, [1, 0x60, 1, 0x7e, 0]),
    ...section(3, [2, 0, 0]),
    ...section(5, [1, 1, 32, 32]),
    ...section(6, [2, 0x7f, 0, 0x41, ...sleb(0), 0x0b, 0x7f, 0, 0x41, ...sleb(1024), 0x0b]),
    ...section(7, [5, ...exported('memory', 2, 0), ...exported('reads_at', 3, 0), ...exported('writes_at', 3, 1), ...exported('init', 0, 0), ...exported('step', 0, 1)]),
    ...section(10, [2, ...uleb(init.length), ...init, ...uleb(step.length), ...step]),
  ]);
}

export function logicPiece(bytes: Buffer): JsonObject {
  const sha = createHash('sha256').update(bytes).digest('hex');
  return { seed: 0, assets: { [sha]: bytes.toString('base64') }, items: { e: { kind: 'logic@1', params: { program: sha, budget: { fuel: FUEL_BUDGET } } } } };
}

export async function stepFuel(logic: LogicProcess, piece: JsonObject, what: string): Promise<number> {
  const baked = await logic.call({ call: 'bake', piece, track: [], steps: 2 });
  expect(baked['ok'], `deep-logic bakes ${what} (ok: true): ${show(baked)}`).toBe(true);
  expect(arr(baked['traps'] ?? [], `${what}: traps`), `${what} traps nothing`).toEqual([]);
  const fuel = arr(baked['steps'], `${what}: steps`).map((s, i) => num(obj(obj(obj(s, `${what}: steps[${i}]`)['items'], `${what}: steps[${i}].items`)['e'], `${what}: steps[${i}].items.e`)['fuel'], `${what}: steps[${i}].items.e.fuel`));
  expect(fuel.length, `${what}'s bake holds its steps' fuel`).toBeGreaterThan(0);
  return Math.max(...fuel);
}

export async function openView(logic: LogicProcess, piece: JsonObject, what: string): Promise<string> {
  const opened = await logic.call({ call: 'view', piece, span: 'open' });
  expect(opened['ok'], `deep-logic opens a live view of ${what} (ok: true): ${show(opened)}`).toBe(true);
  return str(opened['session'], `${what}: view session`);
}

export interface Recorded { app: number; web: number; fuel: [number, number]; model: string }
export function record(about: JsonObject, model: unknown): Recorded {
  const held = obj(JSON.parse(readFileSync(RECORD_FILE, 'utf8')) as Json, 'crates/deep-logic/metering.json');
  const readings = (Array.isArray(held['readings']) ? held['readings'] : [held]).map((r, i) => obj(r, `metering.json reading ${i}`));
  const own = readings.find((r) => isObject(r['fingerprint']) && r['fingerprint']['model'] === model);
  const slowest = obj(about['ns_per_fuel'], 'about: ns_per_fuel');
  const chosen = own ?? readings[0]!;
  const fuel = obj(chosen['fuel'], 'metering.json: fuel');
  const per = own ? obj(own['ns_per_fuel'], 'metering.json: ns_per_fuel') : slowest;
  return {
    app: num(per['app'], 'record ns_per_fuel.app'), web: num(per['web'], 'record ns_per_fuel.web'),
    fuel: [num(fuel['bench'], 'record fuel.bench'), num(fuel['twin'], 'record fuel.twin')],
    model: own ? String(model) : `the slowest reading, ${show(obj(chosen['fingerprint'] ?? {}, 'fingerprint')['model'] ?? null)}`,
  };
}

export async function timed(b: Bench, body: () => Promise<{ value: number; count: number }>): Promise<Run> {
  const start = loadNow();
  const mark = b.idleMark();
  const t0 = performance.now();
  const { value, count } = await body();
  const wallMs = performance.now() - t0;
  const idle = b.idleSince(mark);
  return { value, idle, load: { start, end: loadNow() }, count, wallMs };
}

const PAGE = `<!doctype html><meta charset="utf-8"><script type="module">
const post = (path, body) => fetch(path, { method: 'POST', body: JSON.stringify(body) });
try {
  const runner = await import('/runner.mjs');
  const { bench, twin, floorMs, least } = await (await fetch('/requests.json')).json();
  const time = async (req) => { const t = performance.now(); const r = await runner.bake(req); return [performance.now() - t, r]; };
  for (let i = 0; i < 2; i++) { await time(bench); await time(twin); }
  for (;;) {
    const next = await (await fetch('/next')).json();
    if (!next.go) break;
    const pairs = [];
    const start = performance.now();
    while (pairs.length < least || performance.now() - start < floorMs) {
      const [b, rb] = await time(bench);
      const [w, rw] = await time(twin);
      pairs.push({ bench: b, twin: w, fuel: [Object.values(rb.steps[0].items)[0].fuel, Object.values(rw.steps[0].items)[0].fuel] });
    }
    await post('/run', { pairs });
  }
  await post('/done', { userAgent: navigator.userAgent });
} catch (e) { await post('/error', { error: String((e && e.stack) || e) }); }
</script>`;

export interface Page { runs: Run[]; userAgent: string; fuelSeen: string[] }

export async function chromeRuns(b: Bench, source: string, requests: { bench: Json; twin: Json }, steps: number, fuel: [number, number]): Promise<Page> {
  const chrome = process.env['CHROME_BIN'] ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  if (!existsSync(chrome)) throw Error(`BLOCKED: no Chrome at ${chrome} (set CHROME_BIN); headless Chrome is the web host the criterion names`);
  const profile = mkdtempSync(join(tmpdir(), 'deep-3530-chrome-'));
  const runs: Run[] = [];
  const fuelSeen: string[] = [];
  let mark: unknown = null;
  let loadStart = Number.NaN;
  let t0 = 0;
  let settle: (ua: string) => void = () => undefined;
  let fail: (e: Error) => void = () => undefined;
  const done = new Promise<string>((res, rej) => { settle = res; fail = rej; });
  const send = (res: ServerResponse, type: string, text: string): void => { res.writeHead(200, { 'content-type': type }); res.end(text); };
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    if (req.method === 'POST') {
      const idle = req.url === '/run' ? b.idleSince(mark) : null;
      const wallMs = performance.now() - t0;
      const end = loadNow();
      let body = '';
      req.on('data', (c: Buffer) => { body += c.toString('utf8'); });
      req.on('end', () => {
        res.end('ok');
        try {
          const posted = obj(JSON.parse(body) as Json, `the page's ${req.url ?? ''} post`);
          if (req.url === '/error') fail(Error(`the page failed: ${str(posted['error'], 'error')}`));
          else if (req.url === '/done') settle(str(posted['userAgent'], 'userAgent'));
          else if (req.url === '/run') {
            const pairs = arr(posted['pairs'], 'pairs').map((p, i) => obj(p, `pairs[${i}]`));
            const readings = pairs.map((p, i) => {
              const seen = arr(p['fuel'], `pairs[${i}].fuel`).map((f) => num(f, 'fuel'));
              if (seen[0] !== fuel[0] || seen[1] !== fuel[1]) fuelSeen.push(`run ${runs.length + 1} pair ${i + 1}: ${show(seen)}`);
              return ((num(p['bench'], 'bench ms') - num(p['twin'], 'twin ms')) * 1e6) / (steps * (fuel[0] - fuel[1]));
            });
            runs.push({ value: median(readings), idle, load: { start: loadStart, end }, count: pairs.length, wallMs });
          }
        } catch (e) { fail(e as Error); }
      });
      return;
    }
    if (req.url === '/') send(res, 'text/html', PAGE);
    else if (req.url === '/runner.mjs') send(res, 'text/javascript', source);
    else if (req.url === '/requests.json') send(res, 'application/json', JSON.stringify({ ...requests, floorMs: FLOOR_MS, least: LEAST_PAIRS }));
    else if (req.url === '/next') {
      const go = runs.length < RUNS;
      if (go) { loadStart = loadNow(); mark = b.idleMark(); t0 = performance.now(); }
      send(res, 'application/json', JSON.stringify({ go }));
    } else { res.writeHead(404); res.end(); }
  });
  await new Promise<void>((res) => server.listen(0, '127.0.0.1', () => res()));
  const port = (server.address() as AddressInfo).port;
  const child = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    '--use-mock-keychain', '--password-store=basic', '--disable-background-networking', '--disable-component-update',
    `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/`], { detached: true, stdio: 'ignore' });
  let timer: NodeJS.Timeout | undefined;
  try {
    const bounded = new Promise<string>((_, rej) => {
      // deadline: Chrome's start, two warm-up pairs and six runs of about a third of a second each end well within three minutes
      timer = setTimeout(() => rej(Error(`headless Chrome posted ${runs.length} of ${RUNS} runs`)), PAGE_MS);
    });
    const userAgent = await Promise.race([done, bounded]);
    return { runs, userAgent, fuelSeen };
  } finally {
    clearTimeout(timer);
    try { if (child.pid) process.kill(-child.pid, 'SIGKILL'); } catch { void 0; }
    server.close();
    rmSync(profile, { recursive: true, force: true });
  }
}

export async function judged(ctx: TestContext, what: string, limit: number, all: Run[]): Promise<void> {
  expect(all.length, `${what}: a warm-up run and five timed runs`).toBe(RUNS);
  const runs = all.slice(1);
  const b = await bench();
  const machine = b.fingerprint();
  const values = runs.map((r) => r.value);
  const idle = runs.map((r) => r.idle);
  const loads = runs.map((r) => r.load);
  const verdict = b.judgeLimit({ limit, runs: values, fingerprint: machine, loads, idle });
  const probe = b.judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: machine, loads: runs.map(() => ({ start: 0, end: 0 })), idle: runs.map(() => CORES * 1000) });
  const fit = probe.status === 'PASS';
  const atRest = idle.every((i) => i !== null && i >= 1000);
  const shown = `${what}: ${values.map((v) => v.toFixed(4)).join(', ')} ns per fuel unit against ${limit.toFixed(4)}; each run's idle cores ${idle.map((i) => (i === null ? 'unread' : (i / 1000).toFixed(2))).join(', ')} over ${runs.map((r) => r.count).join(', ')} repeats; one-minute load planted at ${PLANTED_LOAD} on ${CORES} cores; ${String(machine['model'])} macOS ${String(machine['macosBuild'])}${fit ? ', a fit reference Mac' : ''}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
  console.log(`${shown}; each run's wall time ${runs.map((r) => r.wallMs.toFixed(0)).join(', ')} ms`);
  expect(verdict.status, `FAIL ${shown}`).not.toBe('FAIL');
  expect(verdict.status, `BLOCKED ${shown}`).not.toBe('BLOCKED');
  if (verdict.status === 'INCONCLUSIVE') {
    expect(fit && atRest, `FAIL a fit reference Mac whose every run left a core or more idle reads INCONCLUSIVE, so the judge read the planted load and not the runs' idle cores: ${shown}`).toBe(false);
    ctx.skip(`INCONCLUSIVE ${shown}`);
    return;
  }
  expect(verdict.status, shown).toBe('PASS');
}
