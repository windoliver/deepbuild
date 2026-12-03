import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';

export type Obj = Record<string, any>;

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const MIN = 60_000;
export const FUEL_CAP = 10_000_000;
export const FIGURE_FRAME_CPU_NS = 4_000_000;

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };
export const show = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? String(v)).slice(0, n);
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');

const made: string[] = [];
export function tempDir(tag: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `dt184b-${tag}-`)));
  made.push(dir);
  return dir;
}

const children = new Set<ChildProcessWithoutNullStreams>();
const closers: (() => Promise<void>)[] = [];
afterAll(async () => {
  for (const close of closers.splice(0)) await close().catch(() => undefined);
  for (const child of children) {
    child.stdin.end();
    if (child.exitCode === null && child.signalCode === null && child.pid) process.kill(child.pid, 'SIGKILL');
  }
  children.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
// deadline: closing the hub and the replicas is bounded at 2 minutes
}, 2 * MIN);

const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const BIN = join(tmpdir(), `dt184b-bin-${userInfo().uid}-${sha256(REPO).slice(0, 8)}`);
const quoted = (s: string): string => `'${s.replaceAll("'", "'\\''")}'`;

function run(cmd: string, args: string[], cwd: string, env: NodeJS.ProcessEnv, timeoutMs: number): Promise<{ code: number | null; out: string }> {
  return new Promise((done) => {
    // deadline: a build that hangs is killed after timeoutMs so the test fails instead of hanging
    const child = spawn(cmd, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], timeout: timeoutMs, killSignal: 'SIGKILL' });
    let out = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => { out += d; });
    child.stderr.setEncoding('utf8').on('data', (d: string) => { out += d; });
    child.on('error', (e) => { out += String(e); });
    child.on('close', (code) => done({ code, out }));
  });
}

async function throttledBuild(script: string, what: string): Promise<void> {
  const env: NodeJS.ProcessEnv = {
    ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0',
    ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
  };
  // deadline: a build waiting on the throttle or on cargo is bounded at 8 hours
  const r = await run(process.execPath, ['scripts/throttle.mjs', 'build', '--wait', '240', '--', '/bin/sh', '-c', script], REPO, env, 480 * MIN);
  if (r.code !== 0) blocked(`the build of ${what} failed (exit ${r.code}): ${r.out.slice(-3000)}`);
}

let drive: Promise<string> | undefined;
export function driveBin(): Promise<string> {
  if (process.platform !== 'darwin') blocked(`deep-drive's replica runs on macOS only; this is ${process.platform}`);
  const copy = join(BIN, 'deep-drive');
  const script = [
    `mkdir -p ${quoted(BIN)}`,
    'cargo build --locked -q -p deep-replica --bin deep-drive',
    `cp ${quoted(join(TARGET, 'debug', 'deep-drive'))} ${quoted(copy)}`,
  ].join(' && ');
  return (drive ??= throttledBuild(script, 'deep-drive').then(() => copy));
}

let wat: Promise<string> | undefined;
function assembler(): Promise<string> {
  if (wat) return wat;
  const copy = join(tempDir('wat-crate'), 'wat');
  cpSync(join(REPO, 'tests', 'acceptance', '533', 'wat'), copy, { recursive: true });
  const lock = join(copy, 'Cargo.lock');
  writeFileSync(lock, readFileSync(lock, 'utf8').replace(/\n\[\[patch\.unused\]\]\n(?:[^\n[][^\n]*\n?)*/g, '\n'));
  const target = join(TARGET, 'acceptance-184-redraft-3442-over-wat');
  const script = `CARGO_TARGET_DIR=${quoted(target)} cargo build --locked -q --manifest-path ${quoted(join(copy, 'Cargo.toml'))}`;
  wat = throttledBuild(script, "#533's assembler").then(() => join(target, 'debug', 'acceptance-533-wat'));
  return wat;
}

export interface Program { bytes: Buffer; b64: string; sha: string }
export async function assemble(name: string, text: string): Promise<Program> {
  const bin = await assembler();
  const dir = tempDir('wat');
  const file = join(dir, `${name}.wat`);
  writeFileSync(file, text);
  // deadline: assembling one small module is bounded at 2 minutes
  const r = await run(bin, [dir, file], dir, process.env, 2 * MIN);
  expect(r.code, `the WebAssembly text ${name} assembles and validates: ${r.out.slice(-2000)}`).toBe(0);
  const bytes = readFileSync(join(dir, `${name}.wasm`));
  return { bytes, b64: bytes.toString('base64'), sha: sha256(bytes) };
}

export class Replica {
  private buffer = '';
  private readonly lines: string[] = [];
  private readonly waiting: ((line: string) => void)[] = [];
  private stderr = '';
  private constructor(private readonly child: ChildProcessWithoutNullStreams) {
    child.stdout.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      for (let i = this.buffer.indexOf('\n'); i >= 0; i = this.buffer.indexOf('\n')) {
        const line = this.buffer.slice(0, i);
        this.buffer = this.buffer.slice(i + 1);
        if (line.trim() === '') continue;
        const next = this.waiting.shift();
        if (next) next(line);
        else this.lines.push(line);
      }
    });
    child.stderr.setEncoding('utf8').on('data', (d: string) => { this.stderr = (this.stderr + d).slice(-4000); });
    child.on('close', (code, signal) => {
      const line = JSON.stringify({ ok: false, error: { code: 'exited', message: `deep-drive exited (${code ?? signal}): ${this.stderr}` } });
      for (const next of this.waiting.splice(0)) next(line);
    });
  }
  static async start(bin: string): Promise<Replica> {
    const env: NodeJS.ProcessEnv = { ...process.env };
    delete env['DEEP_DRIVE_PLANT'];
    const child = spawn(bin, ['--out', tempDir('drive')], { cwd: REPO, env, stdio: ['pipe', 'pipe', 'pipe'] });
    children.add(child);
    const r = new Replica(child);
    const ready = JSON.parse(await r.next()) as Obj;
    expect(ready['ready'], `deep-drive starts and says it is ready: ${show(ready)}`).toBe(true);
    return r;
  }
  private next(): Promise<string> {
    const line = this.lines.shift();
    if (line !== undefined) return Promise.resolve(line);
    if (this.child.exitCode !== null || this.child.signalCode !== null) return Promise.resolve(JSON.stringify({ ok: false, error: { code: 'exited', message: this.stderr } }));
    return new Promise((done) => this.waiting.push(done));
  }
  async call(call: Obj): Promise<Obj> {
    this.child.stdin.write(`${JSON.stringify(call)}\n`);
    return JSON.parse(await this.next()) as Obj;
  }
}

export interface Body { piece: Obj; assets: Record<string, string> }
export interface Played { piece: string; replica: number; steps: number; fuel: Record<string, number[]>; ceilings: Record<string, number>; reply: Obj }

export class Pool {
  readonly log: Played[] = [];
  private readonly free: number[];
  private readonly queue: ((i: number) => void)[] = [];
  private constructor(private readonly replicas: Replica[], private readonly bodies: Map<string, Body>) { this.free = replicas.map((_, i) => i); }
  static async open(n: number, bodies: Map<string, Body>): Promise<Pool> {
    const bin = await driveBin();
    return new Pool(await Promise.all(Array.from({ length: n }, () => Replica.start(bin))), bodies);
  }
  private take(): Promise<number> {
    const i = this.free.shift();
    return i !== undefined ? Promise.resolve(i) : new Promise((done) => this.queue.push(done));
  }
  private give(i: number): void {
    const next = this.queue.shift();
    if (next) next(i);
    else this.free.push(i);
  }
  readonly hub = async (c: Obj): Promise<Obj> => {
    const { call: _call, piece, ...rest } = c;
    const body = this.bodies.get(String(piece));
    if (!body) return { ok: false, error: { code: 'refused', message: `no piece ${String(piece)} in this test's hub` } };
    const i = await this.take();
    try {
      const reply = await this.replicas[i]!.call({ ...rest, call: 'play', piece: body.piece, assets: body.assets });
      if (reply['ok'] === true) {
        this.log.push({
          piece: String(piece), replica: i, steps: Number(reply['steps']),
          fuel: (reply['fuel'] ?? {}) as Record<string, number[]>, ceilings: (reply['ceilings'] ?? {}) as Record<string, number>,
          reply: { track: reply['track'], step: reply['step'], checkpoints: reply['checkpoints'], final: reply['final'] },
        });
      }
      return reply;
    } finally {
      this.give(i);
    }
  };
}

export const PLAYTEST_DIR = join(REPO, 'packages', 'checks', 'playtest');

export async function openHub(pool: Pool, docs: string[]): Promise<Obj> {
  const hostEntry = await import('../../../packages/extension-host/src/index.ts');
  const { openRecord } = await import('../../../packages/record/src/index.ts');
  const { openAsks } = await import('../../../packages/asks/src/index.ts');
  const { openSupervisor } = await import('../../../packages/supervisor/src/index.ts');
  const manifest = JSON.parse(readFileSync(join(PLAYTEST_DIR, 'deepbuild.json'), 'utf8')) as Obj;
  expect(manifest['checks'], 'the playtest plug-in declares the check kind playtest').toContain('playtest');
  expect(manifest['codes'], 'the playtest plug-in declares the code playtest.over_budget').toContain('playtest.over_budget');
  const dir = tempDir('hub');
  const home = join(dir, 'deepbuild');
  mkdirSync(home, { recursive: true });
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  const trust = await hostEntry.openTrust({ record, now: Date.now });
  const release = [{ id: String(manifest['id']), version: String(manifest['version']), digest: hostEntry.packageDigest(PLAYTEST_DIR) }];
  const host = await hostEntry.openExtensionHost({
    record, asks, supervisor: sup, trust, home, release, now: Date.now, replica: pool.hub,
  } as unknown as Parameters<typeof hostEntry.openExtensionHost>[0]) as unknown as Obj;
  closers.push(async () => { await host['close']().catch(() => undefined); await sup.close().catch(() => undefined); await record.close().catch(() => undefined); });
  await host['ready']();
  const installed = await host['install']({ from: PLAYTEST_DIR, builtBy: null, grant: { docs } });
  const conformance = await host['check'](installed);
  expect(conformance.passed, `the playtest plug-in passes conformance: ${show(conformance)}`).toBe(true);
  const load = await host['load'](installed);
  expect(load.status === 'loaded' && load.place, `the playtest plug-in loads in the hub: ${show(load)}`).toBe('hub');
  return host;
}

export interface Result { outcome: string; testsRun: number; failures: { test: string; message: string; assertion: boolean }[]; evidence: string[]; runs?: Obj[] }
export async function runPlaytest(host: Obj, input: Obj): Promise<Result> {
  // deadline: the check run's own deadline bounds a playtest that hangs
  const spec = { kind: 'playtest', runner: 'deep.canvas.play', inputs: [], depth: 'journey', oracle: 'code', contract: null, play: input };
  return (await host['runCheck']('playtest', spec, { checkout: tempDir('checkout'), deadline: 60 * MIN })) as Result;
}
export const shown = (r: Result): string =>
  `${r.outcome}, testsRun ${r.testsRun}; failures: ${r.failures.map((f) => `[${f.test}] ${f.message}`).join(' | ').slice(0, 3000) || '(none)'}`;

function readingsOf(v: unknown, into: number[]): number[] {
  if (Array.isArray(v)) {
    for (const x of v) readingsOf(x, into);
  } else if (v !== null && typeof v === 'object') {
    for (const [k, x] of Object.entries(v as Obj)) {
      if (k === 'ns_per_fuel' && x !== null && typeof x === 'object' && typeof (x as Obj)['app'] === 'number') into.push((x as Obj)['app'] as number);
      else readingsOf(x, into);
    }
  }
  return into;
}
export function slowestAppReading(): number {
  const path = join(REPO, 'crates', 'deep-logic', 'metering.json');
  expect(existsSync(path), `the logic module's metering record is at ${path}`).toBe(true);
  const readings = readingsOf(JSON.parse(readFileSync(path, 'utf8')), []);
  expect(readings.length, `the metering record holds at least one reading of the app's ns per fuel unit: ${readFileSync(path, 'utf8').slice(0, 600)}`).toBeGreaterThan(0);
  return Math.max(...readings);
}
export function designCeiling(frameCpuNs: number, stepRateHz: number): number {
  const ns = slowestAppReading();
  return Math.min(FUEL_CAP, Math.floor(frameCpuNs * 0.75 / Math.ceil(stepRateHz / 60) / ns));
}
