import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import type { CheckResult } from '../../../packages/conformance/src/index.ts';

export type Obj = { [key: string]: any };
export type { CheckResult };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const TIMEOUT = 5_400_000;
export const DEADLINE = 3_600_000;

export const FLICKS = 705_600_000;
export const STEP = FLICKS / 60;
export const atStep = (k: number): number => Math.round(k * STEP);

export const ID = {
  1: '#933.9a204c15', 2: '#933.a38ca713', 3: '#933.2440fbba', 4: '#933.a592c786', 5: '#933.6c3bd79b',
  6: '#933.5d84ad41', 7: '#933.853306a8', 8: '#933.4dd66f80', 9: '#933.6dc99e8d',
} as const;

export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');

export function criterion(n: keyof typeof ID, text: string): string {
  const id = `#933.${sha256(text.trim().replace(/\s+/g, ' ')).slice(0, 8)}`;
  if (id !== ID[n]) throw Error(`criterion ${n} as this file quotes it hashes to ${id}; the issue's criterion ${n} is ${ID[n]}`);
  return `AC${n} ${id}`;
}

export const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);

const swaps: [string, string][] = [[resolve(REPO), '<checkout>'], [`/private${tmpdir()}`, '<tmp>'], [tmpdir(), '<tmp>'], [homedir(), '~']];
export function redact(text: string): string {
  let out = text;
  for (const [from, to] of swaps) if (from) out = out.split(from).join(to);
  return out;
}
export const show = (v: unknown, n = 1500): string => redact((JSON.stringify(v) ?? 'undefined').slice(0, n));
export const word = (w: string): RegExp => new RegExp(`(^|[^0-9A-Za-z_])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^0-9A-Za-z_])`, 'i');
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 30).join('\n  ')}`).toEqual([]);
}
export function caught(failures: readonly string[], wanted: RegExp, what: string): void {
  expect(failures.some((f) => wanted.test(f)), `${what}: a failure matching ${wanted}; the failures: ${failures.slice(0, 12).join(' | ') || 'none'}`).toBe(true);
}

const made: string[] = [];
export function tempDir(tag: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `deep-933-${tag}-`)));
  made.push(dir);
  return dir;
}
const children: ChildProcess[] = [];
const closers: (() => Promise<void>)[] = [];
afterAll(async () => {
  for (const close of closers.splice(0)) await close().catch(() => undefined);
  for (const c of children.splice(0)) if (c.exitCode === null && c.signalCode === null && c.pid) try { process.kill(c.pid, 'SIGKILL'); } catch { void 0; }
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 120_000);

const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUST_BINS = ['/opt/homebrew/opt/rustup/bin', join(homedir(), '.cargo', 'bin')].filter((d) => existsSync(d));
const CARGO_ENV: NodeJS.ProcessEnv = {
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  ...(RUST_BINS.length ? { PATH: `${RUST_BINS.join(':')}:${process.env['PATH'] ?? ''}` } : {}),
};
let bins = '';
const built = new Map<string, { bin: string; error: string }>();
function binary(name: string, args: string[]): string {
  let b = built.get(name);
  if (!b) {
    if (!bins) bins = tempDir('bins');
    const bin = join(bins, name);
    const run = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, ...CARGO_ENV } });
    const error = run.error ? `cargo could not run: ${run.error.message}` : run.status !== 0
      ? redact(`cargo ${args.join(' ')} failed:\n${(run.stderr ?? '').split('\n').filter((l) => /^error/.test(l)).slice(0, 12).join('\n')}`) : '';
    if (!error) copyFileSync(join(TARGET, 'debug', name), bin);
    b = { bin, error };
    built.set(name, b);
  }
  expect(b.error, `${name} builds on this host`).toBe('');
  return b.bin;
}
export const inputBin = (): string => binary('deep-input', ['build', '--locked', '--bin', 'deep-input']);
export const driveBin = (): string => binary('deep-drive', ['build', '--locked', '-p', 'deep-replica', '--bin', 'deep-drive', '--features', 'env-plants']);

const parse = (l: string): Obj => { try { return JSON.parse(l) as Obj; } catch { return { unparsed: l.slice(0, 400) }; } };

export interface Entry { control: string; t: number; step: number; value: unknown }
export const entriesOf = (list: unknown): Entry[] => (Array.isArray(list) ? list : []).map((e: Obj) => ({ control: String(e['control']), t: Number(e['t']), step: Number(e['t']) / STEP, value: e['value'] }));
export const named = (e: Entry): string => `the entry {control: ${e.control}, step ${e.step}, value ${JSON.stringify(e.value)}}`;
export const isPress = (e: Entry, a: number): boolean => JSON.stringify(e.value) === JSON.stringify({ action: a, repeat: 0 });
export const isRelease = (e: Entry, a: number): boolean => JSON.stringify(e.value) === JSON.stringify({ release: a });

export interface InputRun { hash: string; track: Entry[]; raw: Obj[] }
export function runInput(doc: Obj, ops: Obj[], what: string, planted?: string): InputRun {
  const line = { doc, viewport: [480, 240], fps: [60, 1], ...(planted ? { planted } : {}), ops };
  const r = spawnSync(inputBin(), ['input'], { cwd: REPO, input: `${JSON.stringify(line)}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 300_000, killSignal: 'SIGKILL' });
  expect(r.status, `${what}: deep-input input exits 0; stderr: ${redact((r.stderr ?? '').slice(-1500))}`).toBe(0);
  const a = parse((r.stdout ?? '').split('\n').find((l) => l !== '') ?? '');
  expect(a['ok'], `${what}: deep-input plays the session${planted ? `, which knows the planted program ${planted}` : ''}; it answered ${show(a, 800)}`).toBe(true);
  return { hash: String(a['hash']), track: entriesOf(a['track']), raw: Array.isArray(a['track']) ? a['track'] : [] };
}

export class Replica {
  private buffer = '';
  private readonly waiting: ((line: Obj) => void)[] = [];
  private exited = false;
  private readonly stderr: string[] = [];
  private constructor(readonly child: ChildProcess, readonly out: string) {
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      for (let i = this.buffer.indexOf('\n'); i >= 0; i = this.buffer.indexOf('\n')) {
        const text = this.buffer.slice(0, i);
        this.buffer = this.buffer.slice(i + 1);
        this.waiting.shift()?.(parse(text));
      }
    });
    child.stderr!.setEncoding('utf8').on('data', (d: string) => { this.stderr.push(d); if (this.stderr.length > 200) this.stderr.shift(); });
    child.on('exit', () => { this.exited = true; for (const wake of this.waiting.splice(0)) wake({ exited: true, stderr: this.log() }); });
  }
  log(): string { return redact(this.stderr.join('').slice(-2000)); }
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
    const r = new Replica(child, out);
    const first = await r.next(300_000);
    expect(first['ready'], `deep-drive says {"ready": true}${plant ? ` with DEEP_DRIVE_PLANT=${plant}` : ''}: ${show(first, 400)} ${r.log()}`).toBe(true);
    return r;
  }
  private next(ms: number): Promise<Obj> {
    if (this.exited) return Promise.resolve({ exited: true, stderr: this.log() });
    return new Promise((done) => {
      const timer = setTimeout(() => done({ timedOut: ms }), ms);
      this.waiting.push((line) => { clearTimeout(timer); done(line); });
    });
  }
  async call(line: Obj, ms = 3_000_000): Promise<Obj> {
    const answer = this.next(ms);
    this.child.stdin!.write(`${JSON.stringify(line)}\n`);
    const reply = await answer;
    if (reply['exited'] || reply['timedOut'] || reply['unparsed'] !== undefined) throw Error(`deep-drive gave no JSON reply to ${String(line['call'])}: ${show(reply, 600)}`);
    return reply;
  }
}

const ulid = (n: number): string => `01JB933G${String(n).padStart(18, '0')}`;
export const DOC = {
  sprint: ulid(1), noToggle: ulid(2), rebind: ulid(3), fireUnbound: ulid(4), caption: ulid(5), noCaption: ulid(6), shortCaption: ulid(7),
  hud: ulid(8), hudOverflows: ulid(9), redGreen: ulid(10), orangeBlue: ulid(11), motion: ulid(12), flashIgnores: ulid(13),
  hazardClose: ulid(14), hazardRaised: ulid(15), hueOnly: ulid(16), pickup: ulid(17), dullTier: ulid(18),
} as const;
export interface Stored { document: Obj; assets: Record<string, string> }
const DOCS = new Map<string, Stored>();
export function putDoc(doc: string, document: Obj, assets: Record<string, Buffer>): string {
  DOCS.set(`${doc}@1`, { document, assets: Object.fromEntries(Object.entries(assets).map(([sha, b]) => [sha, b.toString('base64')])) });
  return `${doc}@1`;
}

export interface Played { piece: string; call: Obj; reply: Obj }
export class Pool {
  readonly log: Played[] = [];
  private readonly free: number[];
  private readonly queue: ((i: number) => void)[] = [];
  private constructor(readonly replicas: Replica[]) { this.free = replicas.map((_, i) => i); }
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
  async play(line: Obj, piece = ''): Promise<Obj> {
    const i = await this.take();
    try {
      const reply = await this.replicas[i]!.call({ ...line, call: 'play' });
      this.log.push({ piece, call: Object.fromEntries(Object.entries(line).filter(([k]) => k !== 'document' && k !== 'assets')), reply });
      return reply;
    } finally {
      this.give(i);
    }
  }
  readonly hub = async (c: Obj): Promise<Obj> => {
    const { call: _call, piece, ...run } = c;
    const d = DOCS.get(String(piece));
    if (!d) return { ok: false, error: { code: 'refused', message: `no piece ${String(piece)} in this test's hub` } };
    return this.play({ ...run, document: d.document, assets: d.assets }, String(piece));
  };
  readonly direct = async (piece: string, run: Obj): Promise<Obj> => {
    const reply = await this.hub({ ...run, call: 'play', piece });
    if (reply['ok'] !== true) throw Error(JSON.stringify(reply['error'] ?? reply));
    return reply;
  };
  files(): string[] {
    const out: string[] = [];
    const walk = (dir: string): void => { for (const e of readdirSync(dir)) { const p = join(dir, e); if (statSync(p).isDirectory()) walk(p); else out.push(p); } };
    for (const r of this.replicas) if (existsSync(r.out)) walk(r.out);
    return out;
  }
}

export const PLAYTEST_DIR = join(REPO, 'packages', 'checks', 'playtest');
export const PLAYTEST_ID = 'deepbuild/playtest';
export const ACCESS = 'access.game';
export const CODES = ['access.rebind', 'access.hold', 'access.caption', 'access.text', 'access.color', 'access.motion'] as const;

export function accessDeclared(): void {
  const m = JSON.parse(readFileSync(join(PLAYTEST_DIR, 'deepbuild.json'), 'utf8')) as Obj;
  expect(m['checks'], `the playtest plug-in's manifest declares the check kind ${ACCESS}`).toContain(ACCESS);
  const codes = (Array.isArray(m['codes']) ? m['codes'] : Object.keys(m['codes'] ?? {})) as string[];
  for (const c of CODES) expect(codes, `the playtest plug-in's manifest lists the code ${c}`).toContain(c);
}

export interface Hub { host: Obj; pool: Pool }
export async function openHub(o: { replicas?: number; plant?: string } = {}): Promise<Hub> {
  accessDeclared();
  const pool = await Pool.open(o.replicas ?? 2, o.plant);
  const hostEntry = await import('../../../packages/extension-host/src/index.ts');
  const { openRecord } = await import('../../../packages/record/src/index.ts');
  const { openAsks } = await import('../../../packages/asks/src/index.ts');
  const { openSupervisor } = await import('../../../packages/supervisor/src/index.ts');
  const dir = tempDir('hub');
  const home = join(dir, 'deepbuild');
  mkdirSync(home, { recursive: true });
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  const trust = await hostEntry.openTrust({ record, now: Date.now });
  const m = JSON.parse(readFileSync(join(PLAYTEST_DIR, 'deepbuild.json'), 'utf8')) as Obj;
  const release = [{ id: PLAYTEST_ID, version: String(m['version']), digest: hostEntry.packageDigest(PLAYTEST_DIR) }];
  const host = await hostEntry.openExtensionHost({
    record, asks, supervisor: sup, trust, home, release, now: Date.now, replica: pool.hub,
  } as unknown as Parameters<typeof hostEntry.openExtensionHost>[0]) as unknown as Obj;
  closers.push(async () => { await host['close']().catch(() => undefined); await sup.close().catch(() => undefined); await record.close().catch(() => undefined); });
  await host['ready']();
  const installed = await host['install']({ from: PLAYTEST_DIR, builtBy: null, grant: { docs: Object.values(DOC) } });
  const conformance = await host['check'](installed);
  expect(conformance.passed, `${PLAYTEST_ID} passes conformance: ${show(conformance)}`).toBe(true);
  const load = await host['load'](installed);
  expect(load.status === 'loaded' && load.place, `${PLAYTEST_ID} loads in the hub: ${show(load)}`).toBe('hub');
  return { host, pool };
}
export function hubOnce(o: { replicas?: number; plant?: string } = {}): () => Promise<Hub> {
  let opened: Promise<Hub> | undefined;
  return () => (opened ??= openHub(o));
}

export const SEED = 933;
export const RUNS = 5;
export const SPAN_STEPS = 720;
export const BOT: Obj = { policy: { pick: { moves: { from: ['left', 'right'], every: 0.5 } } } };
export const IFACE: Obj = {
  actions: {
    left: { control: 'moves', action: 'left' }, right: { control: 'moves', action: 'right' }, jump: { control: 'moves', action: 'jump' },
    sprint: { control: 'moves', action: 'sprint' }, fire: { control: 'buttons', action: 'fire' }, use: { control: 'buttons', action: 'use' },
  },
};
export interface Access { meaningful?: string[]; hud?: string[]; sides?: Obj[]; classes?: Obj[]; tiers?: string[]; frames?: Obj }
export const accessInput = (piece: string, a: Access = {}): Obj => ({
  piece, seed: SEED, runs: RUNS, bots: [BOT], span: { steps: SPAN_STEPS }, play: IFACE,
  meaningful: a.meaningful ?? [], hud: a.hud ?? [], sides: a.sides ?? [], classes: a.classes ?? [], ...(a.tiers ? { tiers: a.tiers } : {}), ...(a.frames ? { frames: a.frames } : {}),
});
export const accessSpec = (input: Obj): Obj => ({ kind: ACCESS, runner: 'deep.canvas.play', inputs: [], depth: 'journey', oracle: 'code', contract: null, play: input });
export async function runAccess(hub: Hub, input: Obj): Promise<CheckResult> {
  return (await hub.host['runCheck'](ACCESS, accessSpec(input), { checkout: tempDir('checkout'), deadline: DEADLINE })) as CheckResult;
}

export const shown = (r: CheckResult): string =>
  redact(`${r.outcome}, testsRun ${r.testsRun}; failures: ${r.failures.map((f) => `[${f.test}] ${f.message}`).join(' | ').slice(0, 3000) || '(none)'}`);
export const failuresOf = (r: CheckResult, code: string): CheckResult['failures'] =>
  r.failures.filter((f) => f.message.startsWith(code) && !/^[0-9A-Za-z_.]/.test(f.message.slice(code.length, code.length + 1)));
export const accessFailures = (r: CheckResult): CheckResult['failures'] => r.failures.filter((f) => CODES.some((c) => failuresOf({ ...r, failures: [f] }, c).length > 0));
export const rest = (m: string, code: string): string => m.slice(code.length);
export function passed(r: CheckResult, what: string): void {
  expect(r.outcome, `${what}: ${shown(r)}`).toBe('passed');
  expect(r.testsRun, `${what} counts the runs it played`).toBeGreaterThan(0);
}
export function failsNaming(r: CheckResult, code: string | null, names: RegExp[], what: string): void {
  expect(r.outcome, `${what} fails: ${shown(r)}`).toBe('failed');
  const list = code ? failuresOf(r, code) : accessFailures(r);
  const hit = list.filter((f) => names.every((n) => n.test(code ? `${rest(f.message, code)} ${f.test}` : `${f.message} ${f.test}`)));
  expect(hit.length, `${what}: a failure ${code ? `with ${code}` : 'with an access code'} naming ${names.map(String).join(', ')}: ${shown(r)}`).toBeGreaterThan(0);
}
export function noneWith(r: CheckResult, code: string, what: string): void {
  expect(failuresOf(r, code).map((f) => f.message), `${what}: no failure with ${code}: ${shown(r)}`).toEqual([]);
}

export async function accessKit(pool: Pool): Promise<Obj> {
  const m = (await import(join(PLAYTEST_DIR, 'kit.ts'))) as Obj;
  expect(typeof m['accessKit'], 'the playtest plug-in\'s kit.ts exports accessKit(replica): check.kind@1\'s kit for kind access.game').toBe('function');
  const planted = new Map<string, Promise<Pool>>();
  const replica = (plant: string | null) => async (piece: string, run: Obj): Promise<Obj> => {
    if (plant === null) return pool.direct(piece, run);
    if (!planted.has(plant)) planted.set(plant, Pool.open(1, plant));
    return (await planted.get(plant)!).direct(piece, run);
  };
  return m['accessKit'](replica) as Obj;
}
export function fillOf(kit: Obj, n: string): Obj {
  if (n === 'clean') {
    const cleans = kit['clean']() as Obj[];
    expect(cleans.length, 'the kit has a reference fill').toBeGreaterThan(0);
    return cleans[0]!;
  }
  const p = ((kit['planted'] ?? []) as Obj[]).find((x) => x['name'] === n);
  expect(p, `the kit plants an access.game runner named ${n}: ${show(((kit['planted'] ?? []) as Obj[]).map((x) => x['name']))}`).toBeDefined();
  return p!['fill'] as Obj;
}
export async function runFill(fill: Obj, input: Obj): Promise<CheckResult> {
  return (await fill['run'](accessSpec(input), { checkout: tempDir('fill'), deadline: DEADLINE, now: Date.now })) as CheckResult;
}

const MACHADO: Record<string, number[][]> = {
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.303900]],
};
export const VIEWS = ['seen', 'deuteranopia', 'protanopia', 'tritanopia'] as const;
const lin = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const rgb = (h: string): number[] => [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16) / 255));
export function oklab(h: string, view: typeof VIEWS[number] = 'seen'): number[] {
  const c = rgb(h);
  const [r, g, b] = view === 'seen' ? c : MACHADO[view]!.map((m) => Math.min(1, Math.max(0, m[0]! * c[0]! + m[1]! * c[1]! + m[2]! * c[2]!)));
  const l = Math.cbrt(0.4122214708 * r! + 0.5363325363 * g! + 0.0514459929 * b!);
  const m = Math.cbrt(0.2119034982 * r! + 0.6806995451 * g! + 0.1073969566 * b!);
  const s = Math.cbrt(0.0883024619 * r! + 0.2817188376 * g! + 0.6299787005 * b!);
  return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
}
export const deltaE = (a: string, b: string, view: typeof VIEWS[number] = 'seen'): number => { const p = oklab(a, view); const q = oklab(b, view); return Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!); };
export const lightness = (h: string): number => oklab(h)[0]!;
export const chroma = (h: string): number => { const o = oklab(h); return Math.hypot(o[1]!, o[2]!); };

export const logicBin = (): string => binary('deep-logic', ['build', '--locked', '--bin', 'deep-logic']);
export interface Region { region: string; name: string; offset: number; size: number }
export function layoutOf(piece: Obj, item: string, what: string): Region[] {
  const run = spawnSync(logicBin(), [], { cwd: REPO, input: `${JSON.stringify({ call: 'check', piece })}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const reply = parse((run.stdout ?? '').split('\n').find((l) => l.trim() !== '') ?? '');
  expect(reply['ok'], `${what}: the logic module admits the probe piece: ${show(reply)}`).toBe(true);
  return ((reply['items'] as Obj)[item]['layout']['entries'] as Obj[]).map((e) => ({ region: String(e['region']), name: String(e['name']), offset: Number(e['offset']), size: Number(e['size']) }));
}
