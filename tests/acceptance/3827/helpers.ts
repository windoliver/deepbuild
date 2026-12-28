import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { cpus, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll } from 'vitest';
import { openAsks } from '../../../packages/asks/src/index.ts';
import type { CheckResult, CheckSpec } from '../../../packages/conformance/src/index.ts';
import { openExtensionHost, openTrust, packageDigest, type ActionResult, type ExtensionHost, type InstallFrom } from '../../../packages/extension-host/src/index.ts';
import { openRecord, type Connection, type Event, type RecordStore } from '../../../packages/record/src/index.ts';
import { openSupervisor, type Supervisor } from '../../../packages/supervisor/src/index.ts';
import { budgetsText } from '../../../scripts/budget-tasks.mjs';

export const C1 = '#3827.a40dfadf';
export const C2 = '#3827.94b368ff';
export const C3 = '#3827.78d2044d';
export const C4 = '#3827.00fa5c84';
export const C5 = '#3827.7ed4f5d1';
export const C6 = '#3827.71ed2410';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const DAY = 24 * 60 * MINUTE;
export const IDLE_MINUTES = 5;
export const CHANNELS = ['channels/chat', 'channels/email', 'channels/paseo', 'channels/text'] as const;
export const JOBS = ['jobs/asset-tools', 'jobs/bakes', 'jobs/encode', 'jobs/foley', 'jobs/import', 'jobs/score', 'jobs/speech', 'jobs/typeset'] as const;
export const SOURCES = ['sources/gmail', 'sources/linear'] as const;
export const SHIPPED = [...CHANNELS, ...JOBS, ...SOURCES] as const;
const SOURCE_HOSTS: Record<string, string> = { 'sources/gmail': 'gmail.googleapis.com', 'sources/linear': 'api.linear.app' };
export const QUIET = 'acceptance/quiet';
export const SCORE = 'deepbuild/score';
const YOU: Connection = { writer: 'cli', actor: 'you', scope: 'you' };

for (const key of Object.keys(process.env)) if (/^(CLAUDE|CODEX|DEEP_|AI_AGENT)/.test(key)) delete process.env[key];

const made: string[] = [];
function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh3827-'));
  made.push(dir);
  return dir;
}
const ROOT = tempDir();
mkdirSync(join(ROOT, 'home'));
process.env.HOME = join(ROOT, 'home');
process.env.XDG_CACHE_HOME = join(ROOT, 'cache');

interface Counted { total: { footprintBytes: number | null } }
const reader = (await import(pathToFileURL(join(REPO, 'benchmarks/process-reader.mjs')).href)) as { readSinceStart(pid: number): Counted };

// deadline: each caller says what its pause bounds
const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
export const bytes = (n: number): string => `${n.toLocaleString('en-US')} bytes`;
export const text = (value: unknown): string => JSON.stringify(value) ?? 'undefined';
const sha256 = (data: Uint8Array): string => createHash('sha256').update(data).digest('hex');

export function shared<T>(make: () => Promise<T>): () => Promise<T> {
  let once: Promise<T> | undefined;
  return () => (once ??= make());
}

interface Manifest { id: string; version: string; digest?: string; job_tools?: { host?: string }[] }
const manifestIn = (folder: string): Manifest | undefined => {
  try { return JSON.parse(readFileSync(join(folder, 'deepbuild.json'), 'utf8')) as Manifest; } catch { return undefined; }
};
export function idOf(name: string): string {
  const manifest = manifestIn(join(REPO, 'packages', name));
  assert.ok(manifest, `packages/${name}/deepbuild.json isn't there: this repo ships 14 packages, 4 channels, 8 jobs and 2 sources`);
  return manifest.id;
}
export const idsOf = (names: readonly string[]): string[] => names.map(idOf).sort();

export interface Start { id: string | null; run: string; pid: number; born: string }
export interface Hub {
  dir: string;
  host: ExtensionHost;
  record: RecordStore;
  starts: Start[];
  ids: string[];
  since: number;
  now(): number;
  move(to: number): void;
  close(): Promise<void>;
}

function table(pids: number[]): Map<number, string> {
  const seen = new Map<number, string>();
  if (!pids.length) return seen;
  let out: string;
  try {
    out = execFileSync('ps', ['-o', 'pid=,stat=,lstart=', '-p', pids.join(',')], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' }, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch (error) {
    out = String((error as { stdout?: unknown }).stdout ?? '');
  }
  for (const line of out.split('\n')) {
    const row = /^\s*(\d+)\s+(\S+)\s+(.+?)\s*$/.exec(line);
    if (row && !row[2]!.startsWith('Z')) seen.set(Number(row[1]), row[3]!);
  }
  return seen;
}
export function living(hub: Hub): Start[] {
  const seen = table(hub.starts.map((start) => start.pid));
  return hub.starts.filter((start) => seen.get(start.pid) === start.born);
}
export const processesOf = (hub: Hub, id: string): number[] => living(hub).filter((start) => start.id === id).map((start) => start.pid);
export const startsOf = (hub: Hub, id: string): Start[] => hub.starts.filter((start) => start.id === id);

function watched(real: Supervisor, starts: Start[]): Supervisor {
  return new Proxy(real, {
    get(target, property) {
      const value: unknown = Reflect.get(target, property, target);
      if (property === 'start') {
        return async (spec: Parameters<Supervisor['start']>[0]) => {
          const started = await target.start(spec);
          if (started.status === 'started') starts.push({ id: manifestIn(spec.cwd)?.id ?? null, run: spec.run, pid: started.pid, born: table([started.pid]).get(started.pid) ?? '' });
          return started;
        };
      }
      return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
    },
  });
}

function modelHost(): Promise<Server> {
  const server = createServer((request, response) => {
    request.resume();
    request.on('end', () => {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end('{"outputs":{}}');
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

function copied(from: string, to: string, change: (manifest: Manifest) => void): string {
  cpSync(from, to, { recursive: true });
  for (const entry of readdirSync(to)) if (entry.endsWith('.fixture')) renameSync(join(to, entry), join(to, entry.slice(0, -'.fixture'.length)));
  const file = join(to, 'deepbuild.json');
  const manifest = JSON.parse(readFileSync(file, 'utf8')) as Manifest;
  change(manifest);
  writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
  manifest.digest = packageDigest(to);
  writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
  return to;
}

const hubs: Hub[] = [];
export async function openHub(names: readonly string[], withQuiet = false): Promise<Hub> {
  const dir = tempDir();
  const home = join(dir, 'd');
  mkdirSync(home);
  let clock = Date.now();
  const now = (): number => clock;
  const record = await openRecord({ path: join(dir, 'ledger.db'), now });
  const asks = await openAsks({ record, now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record, asks, now, settings: { asks: { unblock: { deadline_ms: 2 * DAY } } } });
  const trust = await openTrust({ record, now });
  const models = await modelHost();
  const modelAddress = `127.0.0.1:${(models.address() as AddressInfo).port}`;
  const starts: Start[] = [];
  const kept = new Map<string, string>();
  const host = await openExtensionHost({
    record, supervisor: watched(supervisor, starts), trust, home, release: [], now, asks,
    secrets: { get: async (key) => kept.get(key), set: async (key, value) => { kept.set(key, value); }, delete: async (key) => { kept.delete(key); } },
    http: async (request) => { throw Error(`this suite makes no source call, and ${request.url} was asked for`); },
    canvas: async () => ({ outcome: 'qualified' }),
  });
  let closed = false;
  const hub: Hub = {
    dir, host, record, starts, ids: [], since: clock, now,
    move: (to) => { clock = Math.max(clock, to); },
    close: async () => {
      if (closed) return;
      closed = true;
      await host.close().catch(() => undefined);
      await supervisor.close().catch(() => undefined);
      await record.close().catch(() => undefined);
      await new Promise((done) => models.close(done));
      for (const start of living(hub)) try { process.kill(start.pid, 'SIGKILL'); } catch { continue; }
    },
  };
  hubs.push(hub);
  await host.ready();
  const folders = names.map((name, index): { folder: string; grant: NonNullable<InstallFrom['grant']> } => {
    const from = join(REPO, 'packages', name);
    const manifest = manifestIn(from);
    if (!manifest) throw Error(`BLOCKED: setup: packages/${name}/deepbuild.json isn't there, so this repo's package ${name} can't be installed`);
    const remote = (manifest.job_tools ?? []).some((tool) => tool.host !== undefined);
    const folder = remote ? copied(from, join(dir, `package-${index}`), (m) => { for (const tool of m.job_tools ?? []) if (tool.host !== undefined) tool.host = modelAddress; }) : from;
    const reached = SOURCE_HOSTS[name];
    return { folder, grant: reached ? { hosts: [{ host: reached, quota: { calls: 1_000_000, per_ms: 60 * MINUTE } }] } : {} };
  });
  if (withQuiet) folders.push({ folder: copied(join(FIXTURES, 'quiet'), join(dir, 'quiet'), () => undefined), grant: { record: ['session.start'] } });
  for (const { folder, grant } of folders) {
    const id = manifestIn(folder)!.id;
    try {
      const installed = await host.install({ from: folder, builtBy: null, grant });
      const checked = await host.check(installed);
      if (!checked.passed) throw Error(`its conformance fails: ${checked.reasons.join('; ')}`);
      const answer = await host.load(installed);
      if (answer.status !== 'loaded') throw Error(`it didn't load: ${answer.reason}`);
    } catch (error) {
      throw Error(`BLOCKED: setup: ${id} isn't installed and loaded on this suite's hub: ${error instanceof Error ? error.message.split(dir).join('<tmp>') : String(error)}; this is not a pass`);
    }
    hub.ids.push(id);
  }
  hub.ids.sort();
  hub.since = hub.now();
  return hub;
}

afterAll(async () => {
  for (const hub of hubs.splice(0)) await hub.close();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 120_000);

export const idled = (hub: Hub): number => (hub.now() - hub.since) / MINUTE;
export async function idle(hub: Hub, minutes: number): Promise<void> {
  const until = hub.since + minutes * MINUTE + SECOND;
  while (hub.now() < until) {
    hub.move(Math.min(until, hub.now() + MINUTE));
    await hub.host.tick();
  }
}
export async function awake(hub: Hub, ids: readonly string[], ms = 15_000): Promise<string[]> {
  const end = Date.now() + ms;
  for (;;) {
    const up = ids.filter((id) => processesOf(hub, id).length > 0);
    if (!up.length || Date.now() >= end) return up;
    await hub.host.tick();
    // deadline: one look every 100 ms until a process that was told to end has ended, or the caller's bound runs out
    await pause(100);
  }
}
export async function sleeps(hub: Hub, ids: readonly string[]): Promise<void> {
  await idle(hub, IDLE_MINUTES);
  const up = await awake(hub, ids);
  assert.ok(!up.length, `${up.join(' and ')} still ${up.length === 1 ? 'has its process' : 'have their processes'} (pid ${up.flatMap((id) => processesOf(hub, id)).join(', ')}) ${IDLE_MINUTES} idle minutes after the last call, delivery or job: a package whose manifest holds nothing open ends its process then, and nothing here finds one asleep`);
}

export interface Row { id: string; listed: boolean; pids: number[]; footprintBytes: number | null }
export interface Reading { rows: Row[]; processes: number; sum: number | null }
export async function reading(hub: Hub): Promise<Reading> {
  const listed = new Set((await hub.host.loaded()).filter((row) => row.status === 'loaded').map((row) => row.id));
  const live = living(hub);
  const rows = hub.ids.map((id): Row => {
    const pids = live.filter((start) => start.id === id).map((start) => start.pid);
    const read = pids.map((pid) => reader.readSinceStart(pid).total.footprintBytes);
    return { id, listed: listed.has(id), pids, footprintBytes: read.every((n) => n !== null) ? read.reduce<number>((sum, n) => sum + (n ?? 0), 0) : null };
  });
  const held = rows.filter((row) => row.pids.length > 0);
  return { rows, processes: held.reduce((n, row) => n + row.pids.length, 0), sum: held.every((row) => row.footprintBytes !== null) ? held.reduce((sum, row) => sum + (row.footprintBytes ?? 0), 0) : null };
}
export const lines = (read: Reading): string => read.rows
  .map((row) => `  ${row.id}: ${row.pids.length ? `${row.footprintBytes === null ? 'no reading' : bytes(row.footprintBytes)} (pid ${row.pids.join(', ')})` : row.listed ? 'asleep' : 'not listed, no process'}`)
  .join('\n');
export function unread(read: Reading, when: string): void {
  const missing = read.rows.filter((row) => row.pids.length > 0 && row.footprintBytes === null).map((row) => row.id);
  if (missing.length) throw Error(`INCONCLUSIVE: no reading of the footprint of ${missing.join(', ')} ${when}: the reader of #2698 (benchmarks/process-reader.mjs) gave none on ${process.platform}, and a reading that can't be taken is missing, never 0`);
}
export const load = (): string => `a 1-minute load of ${loadavg()[0]!.toFixed(1)} on ${cpus().length} cores`;
export function note(name: string, words: string, value: unknown): void {
  const folder = join(tmpdir(), 'deep-3827-proof');
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, `${name}.json`), `${JSON.stringify({ words, load: load(), value }, null, 2)}\n`);
  console.log(`#3827 reading at ${load()}: ${words}`);
}

export async function endedRuns(hub: Hub): Promise<Set<string>> {
  const runs = new Set<string>();
  for (let after = 0; ;) {
    const page = await hub.record.read({ after, limit: 1000, kinds: ['process.ended'] });
    for (const event of page) runs.add(String((event.data as { run?: unknown }).run));
    if (page.length < 1000) return runs;
    after = page[page.length - 1]!.log_pos;
  }
}

export interface Listing { loaded: string[]; checks: string[]; actions: string[]; hooks: string[]; jobs: string[] }
export async function listing(hub: Hub): Promise<Listing> {
  return {
    loaded: (await hub.host.loaded()).map((row) => `${row.id}@${row.version} ${row.status}`).sort(),
    checks: (await hub.host.checks()).map((check) => `${check.kind} of ${check.extension}`).sort(),
    actions: (await hub.host.actions()).map((action) => `${action.action} of ${action.extension}@${action.version}, ${action.declares}, ${action.exposed ? 'offered' : 'left out'}`).sort(),
    hooks: [...hub.host.hooks()].sort(),
    jobs: hub.host.jobs().flatMap((job) => [`${job.kind} of ${job.plugin}`, ...job.tools.map((tool) => `${job.kind} on ${tool.tool} of ${tool.plugin}`)]).sort(),
  };
}
const times = (rows: string[], row: string): number => rows.filter((other) => other === row).length;
export function differences(before: Listing, after: Listing): string[] {
  return (Object.keys(before) as (keyof Listing)[]).flatMap((list) => [...new Set([...before[list], ...after[list]])].flatMap((row) => {
    const was = times(before[list], row);
    const is = times(after[list], row);
    return was === is ? [] : [`${list} lists "${row}" ${is} ${is === 1 ? 'time' : 'times'}, and listed it ${was} ${was === 1 ? 'time' : 'times'} before`];
  }));
}

export async function echo(hub: Hub): Promise<ActionResult> {
  const answer = await hub.host.callAction({ action: 'ext.quiet.echo', target: { handle: `ext:${QUIET}`, version: '1.0.0' }, input: { say: 'hello' }, caller: YOU });
  hub.since = hub.now();
  return answer;
}
export const ECHOED: ActionResult = { status: 'done', output: { said: 'hello', letters: 5 } };

const HEARD = {
  v: 1, id: '01K74FKZVK8Q2X5R7M3N9P4T6W', kind: 'session.start', writer: 'hook', actor: 'you', scope: 'you', ts: 1_760_013_451_000, log_pos: 1,
  data: { agent: 'claude-code', worktree: '~/src/shop', branch: 'main', thread: '01K74G1Z3X5V7T9R1P3N5M7K9H' }, evidence: [],
} as unknown as Event;
export async function deliver(hub: Hub): Promise<void> {
  await hub.host.deliver([HEARD]);
  hub.since = hub.now();
}
const check = async (hub: Hub, kind: string, spec: Record<string, unknown>): Promise<CheckResult> => {
  const result = await hub.host.runCheck(kind, { kind, runner: 'acceptance-3827', inputs: [], depth: 'job', oracle: 'code', contract: null, ...spec } as CheckSpec, { checkout: hub.dir, deadline: 60_000 });
  hub.since = hub.now();
  return result;
};
export interface Told { pid: number; heard: unknown[] }
export async function told(hub: Hub): Promise<Told> {
  const result = await check(hub, 'ext.quiet.report', {});
  let report: Partial<Told> = {};
  try { report = JSON.parse(result.failures[0]?.message ?? '') as Partial<Told>; } catch { report = {}; }
  assert.ok(typeof report.pid === 'number' && Array.isArray(report.heard), `${QUIET} answers its report check with no report of what it heard: ${text(result)}`);
  return { pid: report.pid, heard: report.heard };
}
export const pitch = (hub: Hub): Promise<CheckResult> => check(hub, 'score.render.pitch', { outputs: {} });

export interface Job { tool: string; outputs: Record<string, string>; check: CheckResult }
export async function job(hub: Hub): Promise<Job> {
  const kind = hub.host.jobs().find((listed) => listed.kind === 'score.render');
  const tool = kind?.tools[0]?.tool;
  const fixture = kind?.descriptor.qualification.fixtures[0];
  const output = kind?.descriptor.output_checks[0];
  assert.ok(kind && tool && fixture && output, `the hub lists no job kind score.render with a tool, a qualification fixture and an output check, as ${SCORE} registers them: ${text(hub.host.jobs().map((listed) => listed.kind))}`);
  const params = hub.host.jobParams(kind.kind, fixture.params);
  const many = Object.fromEntries(Object.entries(kind.descriptor.schema.inputs).filter(([, input]) => input.many).map(([name]) => [name, [] as Uint8Array[]]));
  const wrote = await hub.host.runJobTool(tool, kind.kind, params, many);
  const outputs = Object.fromEntries(Object.entries(wrote).map(([name, data]) => [name, Buffer.from(data).toString('base64')]));
  const result = await check(hub, output, { runner: tool, outputs, job: { params, inputs: {} } });
  return { tool, outputs: Object.fromEntries(Object.entries(wrote).map(([name, data]) => [name, `${data.length} bytes, sha256 ${sha256(data)}`])), check: result };
}

export async function timed<T>(work: () => Promise<T>): Promise<{ answer: T; ms: number }> {
  const from = performance.now();
  const answer = await work();
  return { answer, ms: performance.now() - from };
}
const said = (command: string, ...args: string[]): string => {
  try { return execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; }
};
export function onlyAReading(): string | null {
  if (process.platform !== 'darwin') return `this machine runs ${process.platform}, and the reference Macs run macOS`;
  const macs = JSON.parse(readFileSync(join(REPO, 'crates/deep-show/reference-macs.json'), 'utf8')) as string[];
  const model = said('sysctl', '-n', 'hw.model');
  if (!macs.includes(model)) return `${model || 'this machine'} is not a reference Mac (${macs.join(', ')})`;
  if (!/'AC Power'/.test(said('pmset', '-g', 'batt'))) return 'the machine is not on mains power';
  if (/^\s*lowpowermode\s+1\s*$/m.test(said('pmset', '-g'))) return 'Low Power Mode is on';
  const thermal = said('pmset', '-g', 'therm');
  if ([...thermal.matchAll(/_Limit\s*=\s*(\d+)/g)].some((limit) => Number(limit[1]) < 100)) return 'the thermal state is not nominal';
  return loadavg()[0]! > cpus().length / 2 ? `the machine is under load, ${load()}` : null;
}

export function tallyOf(hub: Hub): () => Promise<Map<string, number>> {
  const read = (hub.host as unknown as { tally?: unknown }).tally;
  if (typeof read !== 'function') throw Error("BLOCKED: #1788's lifecycle tally isn't in this checkout: the extension host keeps no `tally` to read (issue #1788 is open), so whether it counts what a sleeping package registered as held can't be read; this is not a pass");
  return async () => {
    const counts = new Map<string, number>();
    const walk = (value: unknown, names: string[]): void => {
      if (typeof value === 'number') counts.set(names.join(' '), (counts.get(names.join(' ')) ?? 0) + value);
      else if (Array.isArray(value)) for (const item of value) walk(item, names);
      else if (value && typeof value === 'object') {
        const words = Object.entries(value).filter(([, held]) => typeof held === 'string').map(([, held]) => String(held));
        for (const [name, held] of Object.entries(value)) if (typeof held !== 'string') walk(held, [...names, ...words, name]);
      }
    };
    walk(JSON.parse(JSON.stringify(await (read as () => unknown).call(hub.host))), []);
    return counts;
  };
}
export const tallied = (counts: Map<string, number>, id: string, processes: boolean): [string, number][] =>
  [...counts].filter(([name]) => name.includes(id) && /process/i.test(name) === processes).sort(([a], [b]) => a.localeCompare(b));

export function rowTasks(): { id: unknown; command: unknown }[] {
  const budgets = JSON.parse(budgetsText(join(REPO, 'benchmarks/budgets.json'))) as { tasks?: { id?: unknown; command?: unknown; criteria?: unknown }[] };
  return (budgets.tasks ?? []).filter((task) => Array.isArray(task.criteria) && task.criteria.includes(C5)).map((task) => ({ id: task.id, command: task.command }));
}
export const inCheckout = (path: unknown): boolean => typeof path === 'string' && !path.startsWith('/') && !path.split('/').includes('..') && existsSync(join(REPO, path));
