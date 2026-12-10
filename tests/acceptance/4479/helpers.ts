import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll } from 'vitest';
import type { ExtensionHost, Installed } from '../../../packages/extension-host/src/index.ts';
import { openAsks } from '../../../packages/asks/src/index.ts';
import { openLeases, type LeaseTable } from '../../../packages/leases/src/index.ts';
import { openRecord, type Connection, type Event, type RecordStore } from '../../../packages/record/src/index.ts';
import { openSupervisor } from '../../../packages/supervisor/src/index.ts';

for (const key of Object.keys(process.env)) if (key.startsWith('DEEP_') || key.startsWith('CLAUDE') || key.startsWith('CODEX') || key === 'AI_AGENT') delete process.env[key];

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const HOST_ENTRY = new URL('../../../packages/extension-host/src/index.ts', import.meta.url).href;
const CLI = join(REPO, 'packages/cli/dist/main.js');
const NODE = process.execPath;
export const YOU: Connection = { writer: 'app', actor: 'you', scope: 'you' };
export type Line = { [key: string]: any };

const made: string[] = [];
export function tempDir(tag: string): string {
  const dir = realpathSync(mkdtempSync(`/tmp/dh4479-${tag}-`));
  made.push(dir);
  return dir;
}
const HOME = tempDir('home');
process.env.HOME = HOME;
process.env.XDG_CACHE_HOME = join(HOME, '.cache');
mkdirSync(process.env.XDG_CACHE_HOME, { recursive: true });

export const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
const hostModule = () => import(HOST_ENTRY) as Promise<typeof import('../../../packages/extension-host/src/index.ts')>;

function unfixture(dir: string): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) unfixture(path);
    else if (entry.name.endsWith('.fixture')) renameSync(path, path.slice(0, -'.fixture'.length));
  }
}
async function sealed(fixture: string, into: string, manifest: Line, probe: Line): Promise<string> {
  cpSync(join(FIXTURES, fixture), into, { recursive: true });
  unfixture(into);
  writeFileSync(join(into, 'probe.json'), JSON.stringify(probe));
  const file = join(into, 'deepbuild.json');
  writeFileSync(file, JSON.stringify({ ...manifest, digest: '' }, null, 2));
  const { packageDigest } = await hostModule();
  writeFileSync(file, JSON.stringify({ ...manifest, digest: packageDigest(into) }, null, 2));
  return into;
}
export const ROUTE = 'GET /ping';
export const leaseKindOf = (id: string): string => `dh4479.${id.split('/')[1]!}`;
export function resourcePackage(id: string, into: string = tempDir('res')): Promise<string> {
  const name = id.split('/')[1]!;
  return sealed('res', into, {
    id, version: '1.0.0',
    leases: [{ name: leaseKindOf(id), match: 'exact', cap: 100, cooldown: 0, cost: 0 }],
    requires: { preview: ['deep.registerRoute', 'deep.schedule', 'deep.registerView', 'deep.lease'] },
  }, { name, kind: leaseKindOf(id) });
}
export const TINY = 'acme/tiny';
export function tinyPackage(version: string, crashes: boolean): Promise<string> {
  return sealed('tiny', tempDir(`tiny-${version}`), {
    id: TINY, version, checks: ['ext.tiny.probe'], access: { words: ['record'] },
    requires: { preview: ['deep.registerView', 'deep.record.query'] },
  }, { crashes });
}
export async function digestOf(folder: string): Promise<string> {
  return (await hostModule()).packageDigest(folder);
}

export interface World {
  host: ExtensionHost;
  record: RecordStore;
  leases: LeaseTable;
  trust: { answer(c: Connection, project: string, trusted: boolean): Promise<void> };
  close(): Promise<void>;
}
const worlds: World[] = [];
export async function openWorld(): Promise<World> {
  const dir = tempDir('w');
  const home = join(dir, 'd');
  mkdirSync(home);
  const now = (): number => Date.now();
  const record = await openRecord({ path: join(dir, 'ledger.db'), now });
  const asks = await openAsks({ record, now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record, asks, now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  const leases = await openLeases({ record, now });
  const { openExtensionHost, openTrust } = await hostModule();
  const trust = await openTrust({ record, now });
  const host = await openExtensionHost({
    record, supervisor, trust, home, release: [], now, asks, leases,
    secrets: { get: async () => undefined, set: async () => undefined, delete: async () => undefined },
  });
  let closed = false;
  const w: World = {
    host, record, leases, trust,
    close: async () => {
      if (closed) return;
      closed = true;
      const pids = (await recordEvents(record, 'process.tracked').catch(() => [])).map((e) => Number((e.data as { pid?: unknown }).pid));
      await host.close().catch(() => undefined);
      await supervisor.close().catch(() => undefined);
      await record.close().catch(() => undefined);
      for (const pid of pids) if (Number.isSafeInteger(pid) && pid > 1) try { process.kill(pid, 'SIGKILL'); } catch { continue; }
    },
  };
  worlds.push(w);
  await host.ready();
  return w;
}
export async function recordEvents(record: RecordStore, kind?: string): Promise<Event[]> {
  const all: Event[] = [];
  for (let after = 0; ;) {
    const page = await record.read({ after, limit: 1000 });
    all.push(...page);
    if (page.length < 1000) break;
    after = page[page.length - 1]!.log_pos;
  }
  return kind ? all.filter((e) => e.kind === kind) : all;
}
export async function installChecked(host: ExtensionHost, from: string): Promise<Installed> {
  const pkg = await host.install({ from, builtBy: null });
  const checked = await host.check(pkg);
  if (!checked.passed) throw Error(`BLOCKED: setup: ${pkg.id}'s conformance fails: ${checked.reasons.join('; ')}`);
  return pkg;
}

function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
}
async function pidsOfRuns(record: RecordStore, runs: Set<string>): Promise<number[]> {
  return (await recordEvents(record, 'process.tracked')).filter((e) => runs.has(String((e.data as Line).run))).map((e) => Number((e.data as Line).pid));
}
async function routeAnswer(address: string | null): Promise<string> {
  if (!address) return 'no address';
  try {
    const reply = await fetch(`http://${address}/ping`, { signal: AbortSignal.timeout(5_000) });
    return `${reply.status} ${await reply.text()}`;
  } catch {
    return 'refused';
  }
}
type ResourcesOf = (id: string) => unknown;
export function resourcesOfFn(host: ExtensionHost): ResourcesOf | undefined {
  const fn = (host as unknown as { resourcesOf?: ResourcesOf }).resourcesOf;
  return typeof fn === 'function' ? fn.bind(host) : undefined;
}
export function handleCount(resources: unknown): number {
  if (Array.isArray(resources)) return resources.length;
  if (typeof resources === 'number') return resources;
  if (resources && typeof resources === 'object') return Object.values(resources).reduce<number>((n, v) => n + handleCount(v), 0);
  return resources ? 1 : 0;
}
export interface Holdings {
  slots: Record<string, number>; handlers: number; schedules: string[]; views: string[]; leases: number; processes: number; route: string; resources: number | 'no resourcesOf';
}
export async function holdingsOf(w: World, id: string, runs: Set<string>, address: string | null): Promise<Holdings> {
  const row = (await w.host.tally()).find((r) => r.package === id);
  const slots = Object.fromEntries(Object.entries(row?.slots ?? {}).filter(([, n]) => n > 0));
  const schedules = (await w.host.schedules()).filter((s) => s.extension === id).map((s) => s.name).sort();
  const views = [...w.host.installedViews().filter((v) => v.extension === id), ...w.host.projectViews().filter((v) => v.extension === id)].map((v) => v.name).sort();
  const leases = (await w.leases.leases()).filter((l) => l.state === 'held' && l.lease.holder === `ext:${id}`).length;
  const processes = (await pidsOfRuns(w.record, runs)).filter(alive).length;
  const fn = resourcesOfFn(w.host);
  const resources = fn ? handleCount(await fn(id)) : 'no resourcesOf' as const;
  return { slots, handlers: row?.handlers ?? 0, schedules, views, leases, processes, route: await routeAnswer(address), resources };
}
export async function settledHoldings(w: World, id: string, runs: Set<string>, address: string | null, done: (h: Holdings) => boolean): Promise<Holdings> {
  const end = Date.now() + 10_000;
  for (;;) {
    const h = await holdingsOf(w, id, runs, address);
    if (done(h) || Date.now() > end) return h;
    await sleep(100);
  }
}
export const EMPTY: Holdings = { slots: {}, handlers: 0, schedules: [], views: [], leases: 0, processes: 0, route: 'refused', resources: 0 };
export const isEmpty = (h: Holdings): boolean => JSON.stringify({ ...h, resources: h.resources === 'no resourcesOf' ? 0 : h.resources }) === JSON.stringify(EMPTY);
export const rssMiB = (): number => process.memoryUsage().rss / (1 << 20);
export async function turnedOn(w: World, id: string): Promise<{ address: string | null; run: string | null }> {
  const run = (await w.host.loaded()).find((l) => l.id === id)?.run ?? null;
  const on = await w.host.turnOn(id, [ROUTE]).catch((error: Error) => ({ address: null, why: error.message }));
  return { address: on.address, run };
}

const owned = new Set<number>();
afterAll(async () => {
  for (const w of worlds.splice(0)) await w.close().catch(() => undefined);
  for (const pid of owned) try { process.kill(-pid, 'SIGKILL'); } catch { try { process.kill(pid, 'SIGKILL'); } catch { continue; } }
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 120_000);

function childEnv(home: string, confirm: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GH_|GITHUB_|AI_AGENT|VITEST)/.test(key) || key === 'NODE_OPTIONS') continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), PATH: `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C', DEEP_HUB_TEST_CONFIRM: confirm };
}
export interface Hub { pid: number; root: string; socket: string; ready: Line; child: ChildProcess; home: string; confirm: string; stderr(): string }
export function hubHome(): { home: string; root: string; confirm: string } {
  const tmp = tempDir('hub');
  const home = join(tmp, 'h');
  mkdirSync(join(home, '.deepbuild'), { recursive: true });
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  return { home, root: join(home, '.deepbuild'), confirm };
}
export async function startHub(at: { home: string; root: string; confirm: string }, safe: boolean): Promise<Hub | { failed: string }> {
  const child = spawn(NODE, [CLI, 'hub', 'run', ...(safe ? ['--safe'] : [])], { cwd: REPO, env: childEnv(at.home, at.confirm), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  if (child.pid) owned.add(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const ready = await new Promise<Line | undefined>((resolve) => {
    const timer = setTimeout(() => resolve(undefined), 120_000);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (out.includes('\n')) { clearTimeout(timer); try { resolve(JSON.parse(out.split('\n')[0]!)); } catch { resolve(undefined); } }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(undefined); });
  });
  if (ready?.ready !== true) return { failed: `exit ${child.exitCode}, stdout ${JSON.stringify(out.slice(0, 500))}, stderr ${JSON.stringify(err.slice(-2000))}` };
  return { pid: child.pid!, root: at.root, socket: typeof ready.socket === 'string' ? ready.socket : join(at.root, 'hub.sock'), ready, child, home: at.home, confirm: at.confirm, stderr: () => err };
}
export async function stopHub(hub: Hub): Promise<void> {
  if (hub.child.exitCode !== null || hub.child.signalCode !== null) return;
  const exited = new Promise<void>((resolve) => hub.child.once('exit', () => resolve()));
  try { process.kill(hub.pid, 'SIGTERM'); } catch { return; }
  if (!(await Promise.race([exited.then(() => true), sleep(30_000).then(() => false)]))) try { process.kill(-hub.pid, 'SIGKILL'); } catch { return; }
}
export const hubRunning = (hub: Hub): boolean => hub.child.exitCode === null && hub.child.signalCode === null;

export async function call(hub: Hub, role: 'cli' | 'app', method: string, params: Line = {}, timeoutMs = 120_000): Promise<Line> {
  const token = readFileSync(join(hub.root, role === 'app' ? 'app/hub.token' : 'control.token'), 'utf8').trim();
  const start = execFileSync('ps', ['-o', 'lstart=', '-p', String(process.pid)], { env: { ...process.env, LC_ALL: 'C' }, encoding: 'utf8' }).trim();
  return new Promise((resolve, reject) => {
    const sock = net.connect(hub.socket);
    let buffer = '';
    let step = 0;
    let hello: Line = {};
    const timer = setTimeout(() => { sock.destroy(); reject(Error(`no answer to ${method} within ${timeoutMs} ms`)); }, timeoutMs);
    sock.setEncoding('utf8');
    sock.on('error', (error) => { clearTimeout(timer); reject(error); });
    sock.on('data', (chunk: string) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        let line: Line = {};
        try { line = JSON.parse(buffer.slice(0, i)) as Line; } catch { line = {}; }
        buffer = buffer.slice(i + 1);
        if (step === 0) { step = 1; hello = line; sock.write(`${JSON.stringify({ v: 1, hello: role, token, peer: { pid: process.pid, start } })}\n`); }
        else if (step === 1) { step = 2; sock.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`); }
        else if (line.id === 1) { clearTimeout(timer); sock.destroy(); resolve({ ...line, hello }); }
      }
    });
  });
}
export async function hubEvents(hub: Hub): Promise<Line[]> {
  const all: Line[] = [];
  for (let after = 0; ;) {
    const reply = await call(hub, 'cli', 'events.read', { after, limit: 1000 });
    if (reply.error) throw Error(`BLOCKED: events.read was refused: ${JSON.stringify(reply.error)}`);
    const page = reply.result.events as Line[];
    all.push(...page);
    if (page.length < 1000) return all;
    after = page[page.length - 1]!.log_pos;
  }
}
export function deep(hub: Hub, args: string[]): Promise<{ code: number | null; out: string }> {
  return new Promise((resolve) => {
    const child = spawn(NODE, [CLI, ...args], { cwd: hub.home, env: childEnv(hub.home, hub.confirm), stdio: ['ignore', 'pipe', 'pipe'] });
    if (child.pid) owned.add(child.pid);
    let out = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => (out += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (out += d));
    const timer = setTimeout(() => child.kill('SIGKILL'), 120_000);
    child.on('close', (code) => { clearTimeout(timer); if (child.pid) owned.delete(child.pid); resolve({ code, out }); });
  });
}
export async function answerOnTrustedPath(hub: Hub, ask: string, decision: 'allow' | 'deny'): Promise<string> {
  const card = await call(hub, 'cli', 'ask.card', { ask });
  const options = (card.result?.options ?? card.result?.card?.options ?? []) as Line[];
  const option = options.find((o) => o.decision === decision);
  if (!option) return `${ask}'s card offers no ${decision} option: ${JSON.stringify(card).slice(0, 800)}`;
  const ran = await deep(hub, ['inbox', 'answer', ask, String(option.id)]);
  return ran.code === 0 ? '' : `deep inbox answer ${ask} ${String(option.id)} exited ${ran.code}: ${ran.out.slice(-800)}`;
}
export async function waitFor<T>(probe: () => Promise<T | undefined>, ms: number): Promise<T | undefined> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await probe();
    if (v !== undefined || Date.now() > end) return v;
    await sleep(500);
  }
}
