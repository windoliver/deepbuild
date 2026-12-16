import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import type { CheckResult } from '../../../packages/conformance/src/index.ts';

export type Obj = { [key: string]: any };
export type { CheckResult };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');

export const AC = {
  1: '#3991.c809fa9e', 2: '#3991.97e2dae9', 3: '#3991.1fd1ed65', 4: '#3991.2fcaa6d9',
} as const;

export const TIMEOUT = 5_400_000;
export const DEADLINE = 3_600_000;
export const REFERENCE: [number, number] = [1512, 982];
export const PHONE: [number, number] = [2400, 1080];
export const DEVICES = ['keys', 'pad', 'touch'] as const;
export type Device = (typeof DEVICES)[number];
export const HEX = /^[0-9a-f]{16,64}$/;

export const show = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
export const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
export const word = (text: string): RegExp => new RegExp(`(^|[^0-9A-Za-z_])${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^0-9A-Za-z_])`, 'i');
export const startsWithCode = (message: string, code: string): boolean =>
  message.startsWith(code) && !/^[0-9A-Za-z_.]/.test(message.slice(code.length, code.length + 1));

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 40).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], code: string, names: readonly (readonly string[])[], what: string): void {
  expect(failures.length, `${what}: the criterion's judgement fails the planted program`).toBeGreaterThan(0);
  const hit = failures.some((f) => startsWithCode(f, code) && names.every((any) => any.some((n) => word(n).test(f.slice(code.length)))));
  expect(hit, `${what}: a ${code} failure names ${names.map((any) => any.join(' or ')).join(' and ')}; the failures:\n  ${failures.slice(0, 20).join('\n  ')}`).toBe(true);
}

const made: string[] = [];
export function tempDir(tag: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `deep-3991-${tag}-`)));
  made.push(dir);
  return dir;
}
const children: ChildProcess[] = [];
const closers: (() => Promise<void>)[] = [];
afterAll(async () => {
  for (const close of closers.splice(0)) await close().catch(() => undefined);
  for (const c of children.splice(0)) if (c.exitCode === null && c.signalCode === null && c.pid) try { process.kill(c.pid, 'SIGKILL'); } catch (gone) { void gone; }
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 120_000);

const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const TOOLCHAIN = join(homedir(), '.rustup', 'toolchains', '1.99.1-aarch64-apple-darwin', 'bin');
let drive: { bin: string; error: string } | undefined;
export function driveBin(): string {
  if (!drive) {
    const bin = join(tempDir('bins'), 'deep-drive');
    const path = existsSync(TOOLCHAIN) ? `${TOOLCHAIN}:${process.env['PATH'] ?? ''}` : process.env['PATH'] ?? '';
    const args = ['cargo', 'build', '--locked', '-p', 'deep-replica', '--bin', 'deep-drive', '--features', 'env-plants'];
    const run = spawnSync(join(REPO, 'scripts', 'lease'), args, {
      cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, PATH: path, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' },
    });
    const error = run.error ? `scripts/lease could not run: ${run.error.message}` : run.status !== 0
      ? `scripts/lease ${args.join(' ')} failed:\n${(run.stderr ?? '').split('\n').filter((l) => /error/.test(l)).slice(0, 12).join('\n')}` : '';
    if (!error) copyFileSync(join(TARGET, 'debug', 'deep-drive'), bin);
    drive = { bin, error };
  }
  expect(drive.error, 'deep-drive builds with env-plants on this host').toBe('');
  return drive.bin;
}

export class Replica {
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

const ulid = (n: number): string => `01JB3991${String(n).padStart(18, '0')}`;
export const DOC = { shell: ulid(1), deep: ulid(2), trapped: ulid(3) } as const;
const DOCS = new Map<string, Obj>();
export function putShell(doc: string, document: Obj): string {
  DOCS.set(`${doc}@1`, document);
  return `${doc}@1`;
}
export function shellDoc(at: string): Obj {
  const d = DOCS.get(at);
  if (!d) throw Error(`no shell ${at}`);
  return d;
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
  readonly hub = async (c: Obj): Promise<Obj> => {
    const { call: _call, piece, ...run } = c;
    const document = DOCS.get(String(piece));
    if (!document) return { ok: false, error: { code: 'refused', message: `no piece ${String(piece)} in this test's hub` } };
    const i = await this.take();
    try {
      const reply = await this.replicas[i]!.call({ call: 'play', document, assets: {}, ...run });
      this.log.push({ piece: String(piece), call: run, reply });
      return reply;
    } finally {
      this.give(i);
    }
  };
}

export const PLAYTEST_DIR = join(REPO, 'packages', 'checks', 'playtest');
export const PLAYTEST_ID = 'deepbuild/playtest';
export const JOURNEYS_KIND = 'shell.journeys';

export interface Hub { host: Obj; pool: Pool }
export async function openHub(o: { replicas?: number; plant?: string } = {}): Promise<Hub> {
  const pool = await Pool.open(o.replicas ?? 1, o.plant);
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

export const SEED = 3991;
export type Move = { activate: string } | { back: true };
export type Journey = 'moves' | 'layout';
export function journeysInput(piece: string, o: { journeys: Journey[]; moves?: Move[]; devices: readonly Device[]; sizes?: [number, number][] }): Obj {
  return {
    piece, seed: SEED, journeys: o.journeys, ...(o.moves ? { moves: o.moves } : {}), devices: [...o.devices], sizes: o.sizes ?? [REFERENCE], budget: 30,
  };
}
export const journeysSpec = (input: Obj): Obj => ({ kind: JOURNEYS_KIND, runner: 'deep.canvas.play', inputs: [], depth: 'journey', oracle: 'code', contract: null, play: input });
export async function runJourneys(hub: Hub, input: Obj): Promise<CheckResult> {
  return (await hub.host['runCheck'](JOURNEYS_KIND, journeysSpec(input), { checkout: tempDir('checkout'), deadline: DEADLINE })) as CheckResult;
}
export const checkFailures = (r: CheckResult): string[] => r.failures.map((f) => f.message);

export interface Stacked { screen: string | null; control: string | null }
export interface Row { step: number; screen: string | null; layers: string[]; stack: Stacked[]; focus: string | null; focusScreen: string | null; hash: string }
export interface Answer { rows: Row[]; screens: Obj; refused: { code: string; message: string } | null; refusals: Obj[] }

export function screenOrder(document: Obj): string[] {
  const six = ['title', 'settings', 'levels', 'pause', 'game_over', 'credits'];
  const named = Object.keys(document['items']['game']['params']['screens'] as Obj);
  return [...six, ...named.filter((n) => !six.includes(n))];
}
export const nameOf = (order: string[], v: unknown): string | null => {
  if (typeof v === 'number') return v >= 0 ? (order[v] ?? null) : null;
  if (typeof v === 'string' && v !== 'none') return v;
  return null;
};
export function answerOf(reply: Obj, order: string[], what: string): Answer {
  expect(reply['ok'], `${what}: the play answers ok: ${show(reply, 1200)}`).toBe(true);
  const s = reply['shell'] as Obj | undefined;
  expect(s !== null && typeof s === 'object', `${what}: the play answers its shell rows in \`shell\`: ${show(reply, 600)}`).toBe(true);
  expect(Array.isArray(s!['steps']), `${what}: shell.steps is a list, one row a shell step`).toBe(true);
  const rows: Row[] = (s!['steps'] as Obj[]).map((r) => ({
    step: Number(r['step']),
    screen: nameOf(order, r['screen']),
    layers: Array.isArray(r['layers']) ? (r['layers'] as unknown[]).map((l) => nameOf(order, l) ?? String(l)) : [],
    stack: Array.isArray(r['focus_stack']) ? (r['focus_stack'] as Obj[]).map((e) => ({ screen: nameOf(order, e?.['screen']), control: typeof e?.['control'] === 'string' ? e['control'] : null })) : [],
    focus: typeof r['focus'] === 'string' && r['focus'] !== 'none' ? r['focus'] : null,
    focusScreen: nameOf(order, r['focus_screen']),
    hash: String(r['hash']),
  }));
  const refused = s!['refused'] && s!['refused'] !== 'none' ? { code: String(s!['refused']['code']), message: String(s!['refused']['message']) } : null;
  return { rows, screens: (s!['screens'] ?? {}) as Obj, refused, refusals: Array.isArray(s!['refusals']) ? s!['refusals'] as Obj[] : [] };
}

export function playsOf(pool: Pool, piece: string, journey: Journey, device?: Device, size?: [number, number]): Played[] {
  return pool.log.filter((p) => p.piece === piece && p.call['shell']?.['journey'] === journey
    && (device === undefined || p.call['shell']?.['device'] === device)
    && (size === undefined || same(p.call['shell']?.['size'], size)));
}
