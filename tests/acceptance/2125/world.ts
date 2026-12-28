import { mkdirSync, mkdtempSync, existsSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterAll, vi } from 'vitest';
import { openAsks, type Asks } from '../../../packages/asks/src/index.ts';
import { openEvidenceStore, type EvidenceStore } from '../../../packages/evidence/src/index.ts';
import {
  openExtensionHost, openTrust, packageDigest,
  type ExtensionHost, type ExtensionHostOptions, type Installed, type InstallFrom, type ProjectTrust, type ReleaseEntry,
} from '../../../packages/extension-host/src/index.ts';
import { openRecord, type Connection, type Event, type RecordStore } from '../../../packages/record/src/index.ts';
import { openSupervisor, type Supervisor } from '../../../packages/supervisor/src/index.ts';

for (const key of Object.keys(process.env)) {
  if (key.startsWith('CLAUDE') || key.startsWith('DEEP_') || key.startsWith('ANTHROPIC_') || key === 'AI_AGENT') delete process.env[key];
}
process.env.TZ = 'UTC';

export const AC = {
  1: 'AC1 #2125.a28a46d1',
  2: 'AC2 #2125.9a27e74d',
  3: 'AC3 #2125.6d971d6d',
  4: 'AC4 #2125.e1638415',
  5: 'AC5 #2125.0aceef43',
  6: 'AC6 #2125.ec950c98',
  7: 'AC7 #2125.591e3955',
  8: 'AC8 #2125.86c67cb2',
} as const;

export const SECOND = 1_000;
export const MINUTE = 60_000;
export const HOUR = 3_600_000;
export const DAY = 86_400_000;
const MONDAY = Date.UTC(2026, 10, 2);
export function timeOfDay(hms: string): number {
  const [h, m, s] = hms.split(':').map(Number) as [number, number, number];
  return MONDAY + h * HOUR + m * MINUTE + s * SECOND;
}

export const YOU: Connection = { writer: 'app', actor: 'you', scope: 'you' };

export interface Clock { now: () => number; set(at: number): void }
export function clock(start: number): Clock {
  let at = start;
  return { now: () => at, set: (next) => { if (next < at) throw Error('the clock moves forward only'); at = next; } };
}

const made: string[] = [];
export function tempDir(tag: string): string {
  const dir = realpathSync(mkdtempSync(`/tmp/dh2125-${tag}-`));
  made.push(dir);
  return dir;
}
process.env.HOME = tempDir('home');

export function said(e: unknown): string {
  const words: string[] = [];
  for (let at = e; at !== undefined && at !== null; at = (at as Error).cause) {
    words.push(String((at as Error).message ?? at));
    for (const inner of (at as AggregateError).errors ?? []) words.push(said(inner));
  }
  return words.join('; caused by: ');
}
export const settled = (p: Promise<unknown>): Promise<string> => p.then(() => 'resolved', (e: unknown) => `rejected: ${said(e)}`);

export async function untilTrue(holds: () => boolean | Promise<boolean>): Promise<void> {
  while (!(await holds())) await new Promise<void>((resolve) => setImmediate(resolve));
}
export const untilFile = (path: string): Promise<void> => untilTrue(() => existsSync(path));
export const linesOf = (path: string): string[] => (existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean) : []);

export interface World {
  dir: string;
  home: string;
  clock: Clock;
  record: RecordStore;
  evidence: EvidenceStore;
  asks: Asks;
  sup: Supervisor;
  trust: ProjectTrust;
  events(kind: string): Promise<Event[]>;
  close(): Promise<void>;
}
const worlds: World[] = [];
const hosts: ExtensionHost[] = [];
const runsToStop: { sup: Supervisor; run: string }[] = [];

export async function openWorld(c: Clock, dir: string = tempDir('world')): Promise<World> {
  const home = join(dir, 'deepbuild');
  mkdirSync(home, { recursive: true });
  const evidence = await openEvidenceStore({ root: join(dir, 'evidence'), now: c.now });
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: c.now, evidence });
  const asks = await openAsks({ record, now: c.now, deliver: () => undefined });
  const sup = await openSupervisor({ record, asks, now: c.now, settings: { asks: { unblock: { deadline_ms: 2 * DAY } } } });
  const trust = await openTrust({ record, now: c.now });
  const events = async (kind: string): Promise<Event[]> => {
    const all: Event[] = [];
    for (let after = 0; ;) {
      const page = await record.read({ after, limit: 1000, kinds: [kind] });
      all.push(...page);
      if (page.length < 1000) return all;
      after = page[page.length - 1]!.log_pos;
    }
  };
  let closed = false;
  const w: World = {
    dir, home, clock: c, record, evidence, asks, sup, trust, events,
    close: async () => {
      if (closed) return;
      closed = true;
      await sup.close().catch(() => undefined);
      await record.close().catch(() => undefined);
    },
  };
  worlds.push(w);
  return w;
}

export type HostOptions = Partial<Pick<ExtensionHostOptions, 'release' | 'http' | 'canvas' | 'firstParty' | 'record'>> & { ready?: 'left to the test' };

export async function readyWithHeldTimer(h: ExtensionHost): Promise<void> {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  try { await h.ready(); } finally { vi.useRealTimers(); }
}

export async function openHost(w: World, o: HostOptions = {}): Promise<ExtensionHost> {
  const h = await openExtensionHost({
    record: o.record ?? w.record, evidence: w.evidence, supervisor: w.sup, trust: w.trust, home: w.home, release: o.release ?? [], now: w.clock.now, asks: w.asks,
    secrets: { get: async () => undefined, set: async () => undefined, delete: async () => undefined },
    http: o.http ?? (async (request) => { throw new TypeError(`fetch failed: no test server answers ${request.url}`); }),
    ...(o.canvas ? { canvas: o.canvas } : {}), ...(o.firstParty ? { firstParty: o.firstParty } : {}),
  });
  hosts.push(h);
  if (o.ready !== 'left to the test') await readyWithHeldTimer(h);
  return h;
}

export async function closeHost(h: ExtensionHost): Promise<void> {
  hosts.splice(hosts.indexOf(h), 1);
  await h.close();
}

export async function restarted(w: World, o: HostOptions = {}): Promise<{ w: World; h: ExtensionHost }> {
  await w.close();
  const again = await openWorld(w.clock, w.dir);
  const h = await openHost(again, o);
  for (const p of await h.installed()) {
    if (!h.checked(p)) await h.check(p);
    const load = await h.load(p);
    if (load.status !== 'loaded') throw Error(`set-up: ${p.id} loads again after the restart: ${load.reason}`);
  }
  return { w: again, h };
}

export function stopRunAtCleanup(sup: Supervisor, run: string): void {
  runsToStop.push({ sup, run });
}

export async function cleanup(): Promise<void> {
  for (const h of hosts.splice(0)) await h.close().catch(() => undefined);
  for (const { sup, run } of runsToStop.splice(0)) await sup.cleanup(run).catch(() => undefined);
  for (const w of worlds.splice(0)) await w.close().catch(() => undefined);
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}
afterAll(cleanup, 120_000);

export interface PackageManifest { id: string; version?: string; [field: string]: unknown }
export function makePackage(manifest: PackageManifest, index: string, files: Record<string, string> = {}, dir: string = tempDir(`pkg-${manifest.id.replace('/', '-')}`)): string {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.ts'), index);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  const whole = { version: '1.0.0', ...manifest, digest: `d1:${'0'.repeat(64)}` };
  const write = (): void => writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(whole, null, 2)}\n`);
  write();
  whole.digest = packageDigest(dir);
  write();
  return dir;
}
export function releaseEntry(dir: string): ReleaseEntry {
  const m = JSON.parse(readFileSync(join(dir, 'deepbuild.json'), 'utf8')) as { id: string; version: string };
  return { id: m.id, version: m.version, digest: packageDigest(dir) };
}

export async function setUp(h: ExtensionHost, from: string, grant?: InstallFrom['grant']): Promise<Installed> {
  let installed: Installed;
  try { installed = await h.install({ from, builtBy: null, ...(grant ? { grant } : {}) }); } catch (e) { throw Error(`set-up: ${from} installs: ${said(e)}`); }
  const checked = await h.check(installed);
  if (!checked.passed) throw Error(`set-up: ${installed.id} passes its check: ${checked.reasons.join('; ')}`);
  const load = await h.load(installed);
  if (load.status !== 'loaded') throw Error(`set-up: ${installed.id} loads: ${load.reason}`);
  return installed;
}
export const loadedIds = async (h: ExtensionHost): Promise<string[]> => (await h.loaded()).map((p) => p.id).sort();
