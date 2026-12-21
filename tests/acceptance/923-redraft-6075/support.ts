import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';
import type { CheckResult } from '../../../packages/conformance/src/index.ts';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type Obj = { [key: string]: any };
export type Result = CheckResult & { runs?: Obj[] };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BINS = ['/opt/homebrew/opt/rustup/bin', join(process.env['HOME'] ?? '', '.cargo', 'bin')].filter((d) => existsSync(d));
const CARGO_ENV: NodeJS.ProcessEnv = {
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  ...(RUSTUP_BINS.length ? { PATH: `${RUSTUP_BINS.join(':')}:${process.env['PATH'] ?? ''}` } : {}),
};

export const TIMEOUT = 5_400_000;
const DEADLINE = 3_600_000;
export function prebuild(fn: () => void): void { beforeAll(() => { try { fn(); } catch { return; } }, TIMEOUT); }

const inconclusive = (why: string): never => { throw Error(`INCONCLUSIVE: ${why}; this is not a pass`); };
const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };
export function macOnly(): void {
  if (process.platform !== 'darwin') inconclusive('the replica (deep-replica, on deep-app) runs on macOS only and its binaries exit on any other OS');
}

export const show = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
export const word = (text: string): RegExp => new RegExp(`(^|[^0-9A-Za-z_])${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^0-9A-Za-z_])`);
export function obj(value: JsonValue | undefined, what: string): JsonObject {
  expect(typeof value === 'object' && value !== null && !Array.isArray(value), `${what} is an object, got ${show(value)}`).toBe(true);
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

export function runSeed(seed: number, i: number): number {
  const b = Buffer.alloc(12);
  b.writeBigUInt64LE(BigInt(seed));
  b.writeUInt32LE(i, 8);
  return Number(createHash('sha256').update(b).digest().readBigUInt64BE(0) >> 11n);
}

const made: string[] = [];
function tempDir(tag: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `deep-923r-${tag}-`)));
  made.push(dir);
  return dir;
}
const children: ChildProcess[] = [];
const closers: (() => Promise<void>)[] = [];
afterAll(async () => {
  for (const close of closers.splice(0)) await close().catch(() => undefined);
  for (const c of children.splice(0)) if (c.exitCode === null && c.signalCode === null && c.pid) try { process.kill(c.pid, 'SIGKILL'); } catch { continue; }
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 120_000);

function cargo(args: string[], cwd: string, env: NodeJS.ProcessEnv = {}): string {
  const run = spawnSync('cargo', args, { cwd, encoding: 'utf8', maxBuffer: 1 << 26, env: { ...process.env, ...CARGO_ENV, ...env } });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${args.join(' ')} failed:\n${(run.stderr ?? '').split('\n').filter((l) => /error/.test(l)).slice(0, 20).join('\n')}`;
  return '';
}
let bins = '';
const binDir = (): string => (bins ||= tempDir('bins'));

let drive: { bin: string; error: string } | undefined;
export function driveBin(): string {
  if (!drive) {
    const bin = join(binDir(), 'deep-drive-plants');
    const error = cargo(['build', '--locked', '-p', 'deep-replica', '--bin', 'deep-drive', '--features', 'env-plants'], REPO);
    if (!error) copyFileSync(join(TARGET, 'debug', 'deep-drive'), bin);
    drive = { bin, error };
  }
  expect(drive.error, 'deep-drive builds with env-plants').toBe('');
  return drive.bin;
}

let logic: { bin: string; error: string } | undefined;
export function logicBin(): string {
  if (!logic) {
    const bin = join(binDir(), 'deep-logic');
    const error = cargo(['build', '--locked', '--bin', 'deep-logic'], REPO);
    if (!error) copyFileSync(join(TARGET, 'debug', 'deep-logic'), bin);
    logic = { bin, error };
  }
  expect(logic.error, 'deep-logic builds on this host').toBe('');
  return logic.bin;
}
export const checkCall = (p: JsonObject): JsonObject => ({ call: 'check', piece: p });
export function onHost(calls: JsonObject[]): JsonObject[] {
  const run = spawnSync(logicBin(), [], { cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: DEADLINE, killSignal: 'SIGKILL' });
  expect(run.status, `deep-logic exits 0; stderr: ${(run.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, 'deep-logic answers one line a call').toBe(calls.length);
  return lines.map((l, i) => obj(JSON.parse(l) as JsonValue, `deep-logic's reply ${i}`));
}

export interface Program { name: string; bytes: Buffer; b64: string; sha: string }
let wat = '';
function assembler(): string {
  if (wat) return wat;
  const channel = /channel\s*=\s*"([^"]+)"/.exec(readFileSync(join(REPO, 'rust-toolchain.toml'), 'utf8'))?.[1] ?? blocked('rust-toolchain.toml names no channel');
  const target = join(TARGET, 'acceptance-923r-wat');
  const manifest = join(REPO, 'tests', 'acceptance', '416', 'interfaces', 'wat', 'Cargo.toml');
  const error = cargo(['build', '--locked', '--manifest-path', manifest], tmpdir(), { CARGO_TARGET_DIR: target, RUSTUP_TOOLCHAIN: channel });
  if (error) blocked(`the assembler (#416's wat crate) didn't build: ${error}`);
  wat = join(target, 'debug', 'acceptance-416-wat');
  return wat;
}
const assembled = new Map<string, Program>();
export function assemble(name: string, text: string): Program {
  const key = `${name}\n${text}`;
  const known = assembled.get(key);
  if (known) return known;
  const dir = mkdtempSync(join(tmpdir(), 'deep-923r-wat-'));
  try {
    const file = join(dir, `${name}.wat`);
    writeFileSync(file, text);
    const run = spawnSync(assembler(), [dir, file], { encoding: 'utf8', maxBuffer: 1 << 26 });
    if (run.status !== 0) throw Error(`the assembler refused ${name}: ${(run.stderr ?? '').slice(-2000)}`);
    const bytes = readFileSync(join(dir, `${name}.wasm`));
    const p = { name, bytes, b64: bytes.toString('base64'), sha: sha256(bytes) };
    assembled.set(key, p);
    return p;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

class Replica {
  private buffer = '';
  private readonly waiting: ((line: Obj) => void)[] = [];
  private exited = false;
  private readonly stderr: string[] = [];
  private constructor(readonly child: ChildProcess) {
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      for (let i = this.buffer.indexOf('\n'); i >= 0; i = this.buffer.indexOf('\n')) {
        const text = this.buffer.slice(0, i);
        this.buffer = this.buffer.slice(i + 1);
        let line: Obj;
        try { line = JSON.parse(text) as Obj; } catch { line = { unparsed: text.slice(0, 400) }; }
        this.waiting.shift()?.(line);
      }
    });
    child.stderr!.setEncoding('utf8').on('data', (d: string) => { this.stderr.push(d); if (this.stderr.length > 200) this.stderr.shift(); });
    child.on('exit', () => { this.exited = true; for (const wake of this.waiting.splice(0)) wake({ exited: true, stderr: this.log() }); });
  }
  log(): string { return this.stderr.join('').slice(-2000); }
  static async start(bin: string, plant?: string): Promise<Replica> {
    const dir = tempDir('replica');
    const out = join(dir, 'out');
    const home = join(dir, 'home');
    mkdirSync(out, { recursive: true });
    mkdirSync(home, { recursive: true });
    const env: NodeJS.ProcessEnv = { ...process.env, HOME: home };
    delete env['DEEP_DRIVE_PLANT'];
    if (plant) env['DEEP_DRIVE_PLANT'] = plant;
    const child = spawn(bin, ['--out', out], { cwd: REPO, env, stdio: ['pipe', 'pipe', 'pipe'] });
    children.push(child);
    const r = new Replica(child);
    const first = await r.next(300_000);
    if (first['ready'] !== true) throw Error(`deep-drive didn't say {"ready": true}${plant ? ` with DEEP_DRIVE_PLANT=${plant}` : ''}: ${show(first, 400)} ${r.log()}`);
    return r;
  }
  private next(ms: number): Promise<Obj> {
    if (this.exited) return Promise.resolve({ exited: true, stderr: this.log() });
    return new Promise((done) => {
      // deadline: a replica that neither answers nor exits under this machine's load
      const timer = setTimeout(() => done({ timedOut: ms }), ms);
      this.waiting.push((line) => { clearTimeout(timer); done(line); });
    });
  }
  async call(line: Obj, ms = 1_800_000): Promise<Obj> {
    const answer = this.next(ms);
    this.child.stdin!.write(`${JSON.stringify(line)}\n`);
    const reply = await answer;
    if (reply['exited'] || reply['timedOut'] || reply['unparsed'] !== undefined) throw Error(`deep-drive gave no JSON reply to ${String(line['call'])}: ${show(reply, 600)}`);
    return reply;
  }
}

export class Pool {
  private readonly free: number[];
  private readonly queue: ((i: number) => void)[] = [];
  private constructor(private readonly replicas: Replica[]) { this.free = replicas.map((_, i) => i); }
  static async open(n: number, plant?: string): Promise<Pool> {
    const bin = driveBin();
    return new Pool(await Promise.all(Array.from({ length: n }, () => Replica.start(bin, plant))));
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
  async play(run: Obj): Promise<Obj> {
    const i = await this.take();
    try {
      return await this.replicas[i]!.call({ call: 'play', ...run });
    } finally {
      this.give(i);
    }
  }
}

const ulid = (n: number): string => `01JC923R${String(n).padStart(18, '0')}`;
export const DOCS = Array.from({ length: 6 }, (_, k) => ulid(k + 1));

const PLAYTEST_DIR = join(REPO, 'packages', 'checks', 'playtest');
const PLAYTEST_ID = 'deepbuild/playtest';
export interface Hub { host: Obj }
export async function openHub(replica: (c: Obj) => Promise<Obj>): Promise<Hub> {
  const hostEntry = await import('../../../packages/extension-host/src/index.ts');
  const { openRecord } = await import('../../../packages/record/src/index.ts');
  const { openAsks } = await import('../../../packages/asks/src/index.ts');
  const { openSupervisor } = await import('../../../packages/supervisor/src/index.ts');
  const m = JSON.parse(readFileSync(join(PLAYTEST_DIR, 'deepbuild.json'), 'utf8')) as Obj;
  expect(m['checks'], `the playtest plug-in's manifest lists the kind playtest: ${show(m['checks'])}`).toEqual(expect.arrayContaining(['playtest']));
  const dir = tempDir('hub');
  const home = join(dir, 'deepbuild');
  mkdirSync(home, { recursive: true });
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  const trust = await hostEntry.openTrust({ record, now: Date.now });
  const release = [{ id: PLAYTEST_ID, version: String(m['version']), digest: hostEntry.packageDigest(PLAYTEST_DIR) }];
  const host = await hostEntry.openExtensionHost({
    record, asks, supervisor: sup, trust, home, release, now: Date.now, replica,
  } as unknown as Parameters<typeof hostEntry.openExtensionHost>[0]) as unknown as Obj;
  closers.push(async () => { await host['close']().catch(() => undefined); await sup.close().catch(() => undefined); await record.close().catch(() => undefined); });
  await host['ready']();
  const installed = await host['install']({ from: PLAYTEST_DIR, builtBy: null, grant: { docs: DOCS } });
  const conformance = await host['check'](installed);
  expect(conformance.passed, `${PLAYTEST_ID} passes conformance: ${show(conformance)}`).toBe(true);
  const load = await host['load'](installed);
  expect(load.status === 'loaded' && load.place, `${PLAYTEST_ID} loads in the hub: ${show(load)}`).toBe('hub');
  return { host };
}

export const playtestSpec = (input: Obj): Obj => ({ kind: 'playtest', runner: 'deep.canvas.play', inputs: [], depth: 'journey', oracle: 'code', contract: null, play: input });
export async function runCheck(hub: Hub, spec: Obj): Promise<Result> {
  return (await hub.host['runCheck'](String(spec['kind']), spec, { checkout: tempDir('checkout'), deadline: DEADLINE })) as Result;
}
export const shown = (r: Result): string =>
  `${r.outcome}, testsRun ${r.testsRun}; failures: ${r.failures.map((f) => `[${f.test}] ${f.message}`).join(' | ').slice(0, 3000) || '(none)'}`;
