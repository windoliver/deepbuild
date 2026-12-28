import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { vi } from 'vitest';
import { canon, driveBin, inconclusive, Replica, sha256, show, tempDir, type Obj } from '../184/helpers.ts';
import { openHub, pieceOf, playtestSpec, type Pool, type Result } from '../556/helpers.ts';
import { courseInput, keep, lockedSide } from '../1069/stage.ts';
import { entriesOf, GAP_COURSE, GAP_ROUTE, RATE, SEED, WIDE_COURSE, type Course } from '../1069/fixtures.ts';

export { canon, driveBin, inconclusive, Replica, sha256, show, type Obj, type Result };
export { GAP_COURSE, WIDE_COURSE, SEED };

export const TIMEOUT = 5_400_000;
export const RUNS = 20;
export const REPLICA_MB = 500;
export const PLENTY_MB = 1_000_000;

export interface Machine { cores: number; freeMb: number }
export interface Played { session: string; piece: string; seed: number | undefined; bot: boolean; reply: Obj; started: number; ended: number; ms: number }
export type Planted = 'seeds-from-replica-index' | 'grants-one-session-every-replica';

export interface Stage {
  record: Obj;
  table: Obj;
  plays: Played[];
  replicasOf: Map<string, Obj>;
  hostOf: Map<string, Obj>;
  folder: string;
}

let order = 0;
const next = (): number => ++order;

export async function openStage(machine: Machine | null): Promise<Stage> {
  driveBin('debug');
  const folder = tempDir('5877');
  if (machine) {
    const memory = join(folder, 'memory-available-mb');
    writeFileSync(memory, String(machine.freeMb));
    process.env['DEEP_HUB_TEST_CORES'] = String(machine.cores);
    process.env['DEEP_TEST_MEMORY_AVAILABLE_FILE'] = memory;
  } else {
    delete process.env['DEEP_HUB_TEST_CORES'];
    delete process.env['DEEP_TEST_MEMORY_AVAILABLE_FILE'];
  }
  vi.resetModules();
  const { openRecord } = await import('../../../packages/record/src/index.ts');
  const { openLeases } = await import('../../../packages/leases/src/index.ts');
  const { leaseKinds } = await import('../../../packages/env-local/src/index.ts');
  const { REPLICA_LEASE } = await import('../../../packages/hub/src/drive.ts');
  const { CORES } = await import('../../../packages/hub/src/hub-shared.ts');
  const record = await openRecord({ path: join(folder, 'ledger.db'), now: Date.now });
  const table = await openLeases({ record, now: Date.now, cores: CORES });
  for (const kind of leaseKinds) await table.declare('env-local', kind);
  await table.declare('core', REPLICA_LEASE);
  return { record: record as unknown as Obj, table: table as unknown as Obj, plays: [], replicasOf: new Map(), hostOf: new Map(), folder };
}

function tableFor(s: Stage, session: string, waitFor: Promise<unknown> | undefined): Obj {
  if (!waitFor) return s.table;
  return new Proxy(s.table, {
    get(t, key) {
      const own = t[key as string];
      if (key === 'lease' || key === 'ask') return async (...args: unknown[]) => { await waitFor; return own.apply(t, args); };
      return typeof own === 'function' ? own.bind(t) : own;
    },
  });
}

export async function openSession(s: Stage, session: string, o: { plant?: Planted; after?: Promise<unknown> } = {}): Promise<Obj> {
  const { Replicas } = await import('../../../packages/hub/src/drive.ts');
  const leases = tableFor(s, session, o.plant === 'grants-one-session-every-replica' ? o.after : undefined);
  const replicas = new Replicas({ folder: join(s.folder, `replicas-${session}`), now: Date.now, leases: () => leases as never, plant: undefined }) as unknown as Obj;
  const slots = new Set<number>();
  const hub = async (c: Obj): Promise<Obj> => {
    const { call: _call, piece, ...run } = c;
    let slot = 0;
    while (slots.has(slot)) slot += 1;
    slots.add(slot);
    const seed = typeof run['seed'] === 'number' && o.plant === 'seeds-from-replica-index' ? run['seed'] + slot : run['seed'];
    const started = next();
    const at = performance.now();
    try {
      const reply = (await replicas['play']({ ...run, seed, piece: pieceOf(String(piece)) })) as Obj;
      s.plays.push({ session, piece: String(piece), seed: run['seed'] as number | undefined, bot: run['bot'] !== undefined, reply, started, ended: next(), ms: performance.now() - at });
      return reply;
    } finally {
      slots.delete(slot);
    }
  };
  const { host } = await openHub({ hub } as unknown as Pool);
  s.replicasOf.set(session, replicas);
  s.hostOf.set(session, host);
  return host;
}

export async function playtestOf(c: Course, more: Obj = {}): Promise<Obj> {
  const at = keep({ course: c });
  return courseInput(at, await lockedSide(c), { runs: RUNS, ...more });
}

export async function runPlaytest(s: Stage, session: string, input: Obj): Promise<Result & { at_once?: unknown }> {
  const host = s.hostOf.get(session) ?? (await openSession(s, session));
  return (await host['runCheck']('playtest', playtestSpec(input), { checkout: tempDir('checkout5877'), deadline: TIMEOUT })) as Result;
}

export const shownResult = (r: Result): string =>
  `${r.outcome}, testsRun ${r.testsRun}, at_once ${show((r as Obj)['at_once'])}; failures: ${r.failures.map((f) => `[${f.test}] ${f.message}`).join(' | ').slice(0, 2000) || '(none)'}`;

export function runsOf(r: Result): Obj[] {
  const runs = (r as Obj)['runs'];
  return Array.isArray(runs) ? (runs as Obj[]) : [];
}

export function valuesBySeed(s: Stage, session: string): Map<number, string> {
  const out = new Map<number, string>();
  for (const p of s.plays) if (p.session === session && p.bot && typeof p.seed === 'number' && Number(p.reply['steps']) > 0) out.set(p.seed, sha256(canon(p.reply['values'] ?? null)));
  return out;
}

export interface Ran { result: Result; values: Map<number, string> }

export function differences(base: Ran, other: Ran, what: string): string[] {
  const out: string[] = [];
  const theirs = new Map(runsOf(other.result).map((r) => [String(r['test']), r]));
  const ours = runsOf(base.result);
  if (ours.length !== RUNS || theirs.size !== RUNS) out.push(`${what}: ${ours.length} and ${theirs.size} runs, not ${RUNS} each`);
  for (const r of ours) {
    const name = String(r['test']);
    const t = theirs.get(name);
    if (!t) { out.push(`${what}: ${name} is missing`); continue; }
    for (const field of ['track', 'replay'] as const) if (r[field] !== t[field]) out.push(`${what}: ${name} has another ${field}, ${String(t[field])} for ${String(r[field])}`);
    if (canon(r['outcome']) !== canon(t['outcome'])) out.push(`${what}: ${name} has another outcome, ${canon(t['outcome'])} for ${canon(r['outcome'])}`);
    const seed = Number(r['seed']);
    if (base.values.get(seed) !== other.values.get(seed)) out.push(`${what}: ${name} has other values, ${String(other.values.get(seed))} for ${String(base.values.get(seed))}`);
  }
  return out;
}

export function mostHeld(events: Obj[], kind: string): number {
  let held = 0;
  let most = 0;
  for (const e of events) {
    if ((e['data'] as Obj)?.['resource']?.['kind'] !== kind) continue;
    if (e['kind'] === 'lease.acquired') most = Math.max(most, ++held);
    if (e['kind'] === 'lease.released') held -= 1;
  }
  return most;
}

export async function leaseEvents(s: Stage, after = 0): Promise<Obj[]> {
  return (await s.record['read']({ after, limit: 1_000_000, kinds: ['lease.acquired', 'lease.released'] })) as Obj[];
}

export async function headOf(s: Stage): Promise<number> {
  const all = (await s.record['read']({ after: 0, limit: 1_000_000 })) as Obj[];
  return all.reduce((most, e) => Math.max(most, Number(e['log_pos'])), 0);
}

export function waitedTooLong(plays: Played[], bound: number): string[] {
  const ends = [...plays].sort((a, b) => a.ended - b.ended);
  const sessions = [...new Set(ends.map((p) => p.session))];
  const out: string[] = [];
  for (const waiter of sessions) {
    const last = ends.filter((p) => p.session === waiter).at(-1)!;
    let between = 0;
    let most = 0;
    for (const p of ends) {
      if (p === last) break;
      if (p.session === waiter) between = 0;
      else most = Math.max(most, ++between);
    }
    if (most > 2 * bound) out.push(`session ${waiter} waited while the other session finished ${most} plays in a row, more than one run on each of the ${bound} replicas`);
  }
  return out;
}

export function gpuClients(pid: number): number | undefined {
  if (process.platform === 'linux') {
    if (!existsSync('/dev/dri')) return undefined;
    const dir = `/proc/${pid}/fdinfo`;
    return readdirSync(dir).filter((fd) => {
      try { return /^drm-client-id:/m.test(readFileSync(join(dir, fd), 'utf8')); } catch { return false; }
    }).length;
  }
  if (process.platform === 'darwin') {
    const out = spawnSync('ioreg', ['-r', '-c', 'IOAccelerator', '-l', '-w0'], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }).stdout ?? '';
    return out.split(`"IOUserClientCreator" = "pid ${pid},`).length - 1;
  }
  return undefined;
}

export const routeRun = (frames: number[]): Obj => ({ seed: SEED, span: { steps: 360 }, track: entriesOf(GAP_ROUTE, RATE, 'you'), values: [], frames });
