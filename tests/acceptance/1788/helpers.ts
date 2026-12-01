import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { afterAll } from 'vitest';
import type { ExtensionHost, HttpAnswer, HttpRequest, Installed, InstallFrom, Loaded } from '../../../packages/extension-host/src/index.ts';
import type { Core } from '../../../packages/hub/src/core.ts';
import { hubSlots } from '../../../packages/contracts/src/index.ts';
import { openAsks } from '../../../packages/asks/src/index.ts';
import { openLeases } from '../../../packages/leases/src/index.ts';
import { openRecord, type Connection, type Event, type RecordStore } from '../../../packages/record/src/index.ts';
import { openSupervisor, type Supervisor } from '../../../packages/supervisor/src/index.ts';

for (const key of Object.keys(process.env)) if (key.startsWith('DEEP_') || key.startsWith('CLAUDE') || key.startsWith('CODEX') || key === 'AI_AGENT') delete process.env[key];
const made: string[] = [];
export function tempDir(tag: string): string {
  const dir = realpathSync(mkdtempSync(`/tmp/dh1788-${tag}-`));
  made.push(dir);
  return dir;
}
const HOME = tempDir('home');
process.env.HOME = HOME;
process.env.XDG_CACHE_HOME = join(HOME, '.cache');
mkdirSync(process.env.XDG_CACHE_HOME, { recursive: true });

export const SECOND = 1_000;
export const MINUTE = 60_000;
export const DAY = 86_400_000;
export const T0 = Date.UTC(2026, 11, 1, 9, 0, 0);
export const SOURCE_HOST = '127.0.0.1:9';
export const CHORDS = { a: '⌥1', b: '⌥2', c: '⌥3' } as const;
export type Name = keyof typeof CHORDS;
export const NAMES: Name[] = ['a', 'b', 'c'];
export const idOf = (name: string): string => `acceptance/${name}`;
export const D = 'acceptance/d';
export const ENV_DEADLINE = 20_000;
export const YOU: Connection = { writer: 'app', actor: 'you', scope: 'you' };
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const HOST_ENTRY = new URL('../../../packages/extension-host/src/index.ts', import.meta.url).href;
const CONFORMANCE = new URL('../../../packages/conformance/dist/index.js', import.meta.url).href;
const HUB_RUNTIME = new URL('../../../packages/hub/dist/hub-runtime.js', import.meta.url);
// deadline: only paces polls for an event (a load, a stop settling) and bounds them, so a hang becomes a failure
export const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

const hostModule = () => import(HOST_ENTRY) as Promise<typeof import('../../../packages/extension-host/src/index.ts')>;

function copyFixture(name: string, tag: string): string {
  const dir = tempDir(tag);
  cpSync(join(FIXTURES, name), dir, { recursive: true });
  for (const entry of readdirSync(dir)) if (entry.endsWith('.fixture')) renameSync(join(dir, entry), join(dir, entry.slice(0, -'.fixture'.length)));
  return dir;
}
async function stamp(dir: string, manifest: Record<string, unknown>, probe: Record<string, unknown>): Promise<string> {
  writeFileSync(join(dir, 'probe.json'), JSON.stringify(probe));
  const file = join(dir, 'deepbuild.json');
  writeFileSync(file, JSON.stringify({ ...manifest, digest: '' }, null, 2));
  const { packageDigest } = await hostModule();
  writeFileSync(file, JSON.stringify({ ...manifest, digest: packageDigest(dir) }, null, 2));
  return dir;
}
export interface Variant { version?: string; second?: boolean; extraChord?: string; throws?: boolean }
export async function lifecyclePackage(name: Name, variant: Variant = {}): Promise<string> {
  const dir = copyFixture('lifecycle', `pkg-${name}`);
  const preview = ['deep.on', 'deep.registerSource', 'deep.schedule', 'deep.registerAction', 'deep.registerView', ...(variant.throws ? ['deep.record.query'] : [])];
  return stamp(dir, {
    id: idOf(name), version: variant.version ?? '1.0.0', access: { words: ['hosts', 'record'] },
    actions: [`ext.${name}.ping`], sources: [{ name: `ext.${name}.level`, variant: 'polled' }], requires: { preview },
  }, { name, host: SOURCE_HOST, chord: CHORDS[name], ...(variant.second ? { second: true } : {}), ...(variant.extraChord ? { extraChord: variant.extraChord } : {}), ...(variant.throws ? { throws: true } : {}) });
}
export type StopPlant = 'ok' | 'reject' | 'hang';
export async function releasePackage(stop: StopPlant): Promise<{ dir: string; release: string }> {
  const dir = copyFixture('release', 'pkg-d');
  const release = join(tempDir('release'), 'release');
  await stamp(dir, {
    id: D, version: '1.0.0', environments: ['dh-env'],
    leases: [{ name: 'dh.rig', match: 'exact', cap: 10, cooldown: 0, cost: 0 }],
    requires: { preview: ['deep.registerEnvironment', 'deep.lease'] },
  }, { conformance: CONFORMANCE, stop, release });
  return { dir, release };
}
export const GRANT: NonNullable<InstallFrom['grant']> = { record: ['session.start'], hosts: [{ host: SOURCE_HOST, quota: { calls: 1_000_000, per_ms: MINUTE } }] };
export async function installChecked(host: ExtensionHost, from: string): Promise<Installed> {
  const pkg = await host.install({ from, builtBy: null, grant: GRANT });
  const checked = await host.check(pkg);
  if (!checked.passed) throw Error(`BLOCKED: setup: ${pkg.id}@${pkg.version}'s conformance fails: ${checked.reasons.join('; ')}`);
  return pkg;
}
export async function admit(host: ExtensionHost, from: string): Promise<Installed> {
  const pkg = await installChecked(host, from);
  const load = await host.load(pkg);
  if (load.status !== 'loaded') throw Error(`BLOCKED: setup: ${pkg.id}@${pkg.version} didn't load: ${load.reason}`);
  return pkg;
}

export interface Http {
  client: (request: HttpRequest, signal: AbortSignal) => Promise<HttpAnswer>;
  calls: string[];
  hold: string | null;
  held: { url: string; answer: () => void }[];
}
function standIn(): Http {
  let n = 0;
  const http: Http = {
    calls: [], hold: null, held: [],
    client: (request) => {
      http.calls.push(request.url);
      const reply: HttpAnswer = { status: 200, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ value: ++n }) };
      if (http.hold && request.url.includes(http.hold)) return new Promise((resolve) => { http.held.push({ url: request.url, answer: () => resolve(reply) }); });
      return Promise.resolve(reply);
    },
  };
  return http;
}

export interface World {
  dir: string;
  host: ExtensionHost;
  record: RecordStore;
  http: Http;
  now(): number;
  set(to: number): void;
  events(kind?: string): Promise<Event[]>;
  close(): Promise<void>;
}
const worlds: World[] = [];
export async function openWorld(plant?: string): Promise<World> {
  const dir = tempDir('w');
  const home = join(dir, 'd');
  mkdirSync(home);
  let clock = T0;
  const now = (): number => clock;
  const record = await openRecord({ path: join(dir, 'ledger.db'), now });
  const asks = await openAsks({ record, now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record, asks, now, settings: { asks: { unblock: { deadline_ms: 2 * DAY } } } });
  const leases = await openLeases({ record, now });
  const { openExtensionHost, openTrust } = await hostModule();
  const trust = await openTrust({ record, now });
  const http = standIn();
  const host = await openExtensionHost({
    record, supervisor, trust, home, release: [], now, asks, leases, http: http.client,
    secrets: { get: async () => undefined, set: async () => undefined, delete: async () => undefined },
    ...(plant ? { plant: plant as never } : {}),
  });
  const events = (kind?: string) => readEvents(record, kind);
  let closed = false;
  const w: World = {
    dir, host, record, http, now, set: (to) => { clock = Math.max(clock, to); }, events,
    close: async () => {
      if (closed) return;
      closed = true;
      for (const held of http.held.splice(0)) held.answer();
      const pids = (await events('process.tracked').catch(() => [])).map((e) => Number((e.data as { pid?: unknown }).pid));
      await host.close().catch(() => undefined);
      await supervisor.close().catch(() => undefined);
      await record.close().catch(() => undefined);
      stopOwn(pids);
    },
  };
  worlds.push(w);
  await host.ready();
  return w;
}
async function readEvents(record: RecordStore, kind?: string): Promise<Event[]> {
  const all: Event[] = [];
  for (let after = 0; ;) {
    const page = await record.read({ after, limit: 1000 });
    all.push(...page);
    if (page.length < 1000) break;
    after = page[page.length - 1]!.log_pos;
  }
  return kind ? all.filter((e) => e.kind === kind) : all;
}
function stopOwn(pids: number[]): void {
  for (const pid of pids) if (Number.isSafeInteger(pid) && pid > 1) try { process.kill(pid, 'SIGKILL'); } catch { continue; }
}

export async function loadThree(w: World): Promise<Record<Name, Installed>> {
  const out = {} as Record<Name, Installed>;
  for (const name of NAMES) out[name] = await admit(w.host, await lifecyclePackage(name));
  return out;
}
export async function minutes(w: World, n: number): Promise<void> {
  for (let i = 0; i < n; i++) {
    w.set(w.now() + MINUTE);
    await w.host.tick();
    await w.host.idle();
  }
}
export async function runsIn(w: World, schedule: string, from: number, to: number): Promise<number> {
  return (await w.host.runs(schedule)).filter((r) => r.dispatched !== null && r.due > from && r.due <= to).length;
}
export async function seen(w: World, name: Name, version = '1.0.0'): Promise<{ heard: number; pressed: number } | string> {
  const r = await w.host.callAction({ action: `ext.${name}.ping`, target: { handle: `ext:${idOf(name)}`, version }, input: { count: true }, caller: YOU });
  return r.status === 'done' ? (r.output as { heard: number; pressed: number }) : `refused: ${r.reason}`;
}
export const SESSION_START = {
  v: 1, id: '01KB1788SESS10NSTART0000AA', kind: 'session.start', writer: 'hook', actor: 'you', scope: 'you', ts: T0, log_pos: 1,
  data: { agent: 'claude-code', worktree: '~/src/shop', branch: 'main', thread: '01KB1788THREAD000000000000' }, evidence: [],
} as unknown as Event;

export type Row = { package: string; version: string; slots: Record<string, number>; handlers: number; schedules: number; processes: number; chords?: Record<string, number>; leases?: number; calls?: number } & Record<string, unknown>;
export async function tally(host: ExtensionHost): Promise<Row[]> {
  return JSON.parse(JSON.stringify(await host.tally())) as Row[];
}
const sum = (values: Record<string, number> | undefined): number => Object.values(values ?? {}).reduce((a, b) => a + b, 0);
const rowCount = (r: Row): number => sum(r.slots) + r.handlers + r.schedules + sum(r.chords);
const matching = (t: Row[], id?: string, version?: string): Row[] => t.filter((r) => (id === undefined || r.package === id) && (version === undefined || r.version === version));
export const rowsOf = (t: Row[], id?: string, version?: string): number => matching(t, id, version).reduce((n, r) => n + rowCount(r), 0);
export const processesOf = (t: Row[], id?: string): number => matching(t, id).reduce((n, r) => n + r.processes, 0);
export const leasesOf = (t: Row[], id?: string): number => matching(t, id).reduce((n, r) => n + Number(r.leases), 0);
export const chordOf = (t: Row[], chord: string): number => t.reduce((n, r) => n + Number(r.chords?.[chord] ?? 0), 0);
export const shape = (t: Row[]): Record<string, number> => Object.fromEntries(t.flatMap((r) => [
  ...Object.entries(r.slots).map(([k, v]) => [`${r.package}@${r.version} ${k}`, v]),
  [`${r.package}@${r.version} handlers`, r.handlers], [`${r.package}@${r.version} schedules`, r.schedules],
  ...Object.entries(r.chords ?? {}).map(([k, v]) => [`${r.package}@${r.version} chord ${k}`, v]),
]).sort(([a], [b]) => String(a).localeCompare(String(b))));
export const contractSlots = (): string[] => hubSlots().map((row) => (row.variant ? `${row.method}/${row.variant}` : row.method));

export interface KitReport { verdict: 'PASS' | 'FAIL'; failures: string[] }
export type Compare = (expected: Row[], read: Row[], options?: { slots?: readonly string[] }) => KitReport;
export async function kit(): Promise<Compare> {
  const compare = (await hostModule() as unknown as { compareTally?: Compare }).compareTally;
  if (typeof compare !== 'function') throw Error("BLOCKED: the extension host's kit has no lifecycle part: @deepbuild/extension-host exports no compareTally(expected, read, { slots })");
  return compare;
}
export interface Reached { extension: string; version: string; action: string }
export async function press(host: ExtensionHost, chord: string, view: string): Promise<Reached[]> {
  const fn = (host as unknown as { press?: (c: Connection, chord: string, focus: string) => Promise<{ reached: Reached[] }> }).press;
  if (typeof fn !== 'function') throw Error(`BLOCKED: the extension host holds no keymap chords: no press(connection, chord, focus) to press ${chord} in ${view}`);
  return (await fn.call(host, YOU, chord, view)).reached;
}
export async function rollback(host: ExtensionHost, id: string): Promise<unknown> {
  const fn = (host as unknown as { rollback?: (id: string) => Promise<unknown> }).rollback;
  if (typeof fn !== 'function') throw Error(`BLOCKED: the extension host has no rollback(id) to roll ${id} back to the version before`);
  return fn.call(host, id);
}

export interface Hub {
  root: string;
  core: Core;
  host: ExtensionHost;
  at(): number;
  stop(bound?: number): Promise<{ returned: boolean; error: string | null; took: number; said: string[] }>;
  close(): Promise<void>;
}
const hubs: Hub[] = [];
const clocks = new Map<string, number>();
const releases: string[] = [];
export async function hubRoot(packages: string[], release: string[] = []): Promise<{ root: string; releaseFile: string }> {
  const dir = tempDir('hub');
  const root = join(dir, 'r');
  mkdirSync(root);
  const { openExtensionHost, openTrust, packageDigest } = await hostModule();
  const entries = release.map((folder) => {
    const m = JSON.parse(readFileSync(join(folder, 'deepbuild.json'), 'utf8')) as { id: string; version: string };
    return { id: m.id, version: m.version, digest: packageDigest(folder) };
  });
  const releaseFile = join(dir, 'release.json');
  writeFileSync(releaseFile, JSON.stringify(entries));
  const record = await openRecord({ path: join(root, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 2 * DAY } } } });
  const leases = await openLeases({ record, now: Date.now });
  const host = await openExtensionHost({ record, supervisor, trust: await openTrust({ record, now: Date.now }), home: root, release: entries, now: Date.now, asks, leases, http: standIn().client });
  try {
    await host.ready();
    for (const folder of packages) await installChecked(host, folder);
  } finally {
    await host.close().catch(() => undefined);
    await supervisor.close().catch(() => undefined);
    await record.close().catch(() => undefined);
  }
  return { root, releaseFile };
}
export async function openHub(root: string, releaseFile: string, expect: number, plant?: string): Promise<Hub> {
  if (!existsSync(HUB_RUNTIME)) throw Error('BLOCKED: packages/hub/dist/hub-runtime.js is missing; build the hub first');
  const { createCore } = (await import(HUB_RUNTIME.href)) as typeof import('../../../packages/hub/src/hub-runtime.ts');
  const clock = { start: clocks.has(root) ? clocks.get(root)! + SECOND : T0, real: Date.now() };
  const core = createCore({ root, clock, held: [], release: releaseFile, ...(plant ? { plant: plant as never } : {}) }, () => undefined);
  await core.started().catch((e: unknown) => {
    const why = e instanceof Error ? e.message : String(e);
    throw Error(/no deep-hook is built/.test(why) ? `BLOCKED: setup: the hub's core doesn't start in this checkout: ${why.split(fileURLToPath(new URL('../../../', import.meta.url))).join('<checkout>/')}; this is not a pass` : why);
  });
  const host = (core as unknown as { extensions?: ExtensionHost }).extensions;
  if (!host) throw Error("BLOCKED: the hub's core opened no extension host");
  const at = (): number => clock.start + (Date.now() - clock.real);
  const end = Date.now() + 120_000;
  while ((await host.loaded()).length < expect && Date.now() < end) await pause(100);
  let stopped = false;
  const hub: Hub = {
    root, core, host, at,
    stop: async (bound = 0) => {
      let target = at();
      const from = target;
      const hold = (): void => { clock.start = target; clock.real = Date.now(); };
      hold();
      const said: string[] = [];
      const write = process.stderr.write.bind(process.stderr);
      process.stderr.write = ((chunk: unknown, ...rest: unknown[]) => { said.push(String(chunk)); return (write as (...a: unknown[]) => boolean)(chunk, ...rest); }) as typeof process.stderr.write;
      let settled: { error: string | null; at: number } | undefined;
      const stopping = core.stop('requested').then(() => { settled = { error: null, at: target }; }, (e: unknown) => { settled = { error: e instanceof Error ? e.message : String(e), at: target }; });
      try {
        for (let moved = 0; !settled && moved < bound; moved += SECOND) {
          target += SECOND;
          hold();
          for (let i = 0; i < 4 && !settled; i++) { await pause(25); hold(); }
        }
        const until = Date.now() + 15_000;
        while (!settled && Date.now() < until) {
          hold();
          await pause(25);
        }
      } finally {
        process.stderr.write = write;
      }
      stopped = Boolean(settled);
      clocks.set(root, at());
      void stopping;
      return { returned: Boolean(settled), error: settled?.error ?? null, took: (settled?.at ?? target) - from, said: said.join('').split('\n').filter(Boolean) };
    },
    close: async () => {
      const pids = hubEvents(root, 'process.tracked').map((e) => Number(e.data.pid));
      for (const file of releases) writeFileSync(file, 'go');
      if (!stopped) await Promise.race([core.stop('requested').catch(() => undefined), pause(30_000)]);
      stopped = true;
      const sup = (core as unknown as { supervisor?: Supervisor }).supervisor;
      await sup?.close().catch(() => undefined);
      stopOwn(pids);
    },
  };
  hubs.push(hub);
  return hub;
}
export const endHangAtClose = (release: string): void => { releases.push(release); };
export function hubEvents(root: string, kind: string): { kind: string; data: Record<string, unknown> }[] {
  const db = new Database(join(root, 'ledger.db'), { readonly: true, fileMustExist: true });
  try {
    return (db.prepare('SELECT kind, data FROM events WHERE kind = ? ORDER BY log_pos').all(kind) as { kind: string; data: string }[]).map((r) => ({ kind: r.kind, data: JSON.parse(r.data) as Record<string, unknown> }));
  } finally {
    db.close();
  }
}
export const hubState = (root: string): string | null => (existsSync(join(root, 'hub.state')) ? readFileSync(join(root, 'hub.state'), 'utf8').trim() : null);
export function unended(root: string, runs: string[]): { tracked: number; unended: number[] } {
  const tracked = hubEvents(root, 'process.tracked').filter((e) => runs.includes(String(e.data.run)));
  const ended = new Set(hubEvents(root, 'process.ended').filter((e) => runs.includes(String(e.data.run))).map((e) => Number(e.data.pid)));
  return { tracked: tracked.length, unended: tracked.map((e) => Number(e.data.pid)).filter((pid) => !ended.has(pid)) };
}
export const sandboxRuns = (loaded: Loaded[]): string[] => loaded.flatMap((l) => (l.run ? [l.run] : []));
export async function holdEnvironment(host: ExtensionHost): Promise<void> {
  const reserve = createServer();
  reserve.listen(0, '127.0.0.1');
  await once(reserve, 'listening');
  const address = reserve.address();
  if (!address || typeof address === 'string') throw Error('BLOCKED: setup: no free port on 127.0.0.1');
  await new Promise<void>((resolve) => reserve.close(() => resolve()));
  const runtime = await host.environment('dh-env');
  await runtime.up({ health: '/health', token: 'dh1788-held', warmup: 0 } as never, { port: address.port, token: `run-dh1788-${address.port}` } as never, tempDir('checkout'), ENV_DEADLINE);
}
export async function fourHub(stop: StopPlant, plant?: string): Promise<{ hub: Hub; root: string; releaseFile: string; release: string; runs: string[] }> {
  const d = await releasePackage(stop);
  endHangAtClose(d.release);
  const three = await Promise.all(NAMES.map((n) => lifecyclePackage(n)));
  const { root, releaseFile } = await hubRoot([d.dir, ...three], [d.dir]);
  const hub = await openHub(root, releaseFile, 4, plant);
  const loaded = await hub.host.loaded();
  if (loaded.length !== 4) throw Error(`BLOCKED: setup: the hub loaded ${loaded.map((l) => l.id).join(', ') || 'nothing'}, not d, a, b and c`);
  await holdEnvironment(hub.host);
  return { hub, root, releaseFile, release: d.release, runs: sandboxRuns(loaded) };
}

afterAll(async () => {
  for (const h of hubs.splice(0)) await h.close().catch(() => undefined);
  for (const w of worlds.splice(0)) await w.close().catch(() => undefined);
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 180_000);
