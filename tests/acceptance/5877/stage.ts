import { spawnSync } from 'node:child_process';
import { readdirSync, readlinkSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { canon, driveBin, tempDir } from '../184/helpers.ts';
import { openHub, pieceOf, playtestSpec, runCheck, shown, type Obj, type Pool, type Result } from '../556/helpers.ts';
import { GAP_COURSE, JITTER, RUNS, SEED, jumper } from '../1069/fixtures.ts';
import { courseInput, keep, lockedSide } from '../1069/stage.ts';

export { RUNS, SEED, shown, type Obj, type Result };
export { TIMEOUT, logicBin, prebuild } from '../1069/helpers.ts';

export const AC = {
  1: '#5877.302e4cb6', 2: '#5877.5627d6fa', 3: '#5877.8eb02909', 4: '#5877.98cd357e', 5: '#5877.60f47343', 6: '#5877.f070621c',
} as const;

export const REPLICA_MB = 500;
export interface Machine { performanceCores: number; freeMb: number }
export const PLENTY_MB = 100 * REPLICA_MB;
export const machineFor = (atOnce: number): Machine => ({ performanceCores: atOnce + 2, freeMb: PLENTY_MB });

export interface Call { session: string; seed: unknown; bot: boolean; frames: number; start: number; end: number; reply: Obj }
export interface Stage { leases: Obj; replicas: Obj; calls: Call[]; session: (name: string) => Promise<Obj> }

export async function replicaLeaseOf(machine?: Machine): Promise<Obj> {
  const drive = (await import('../../../packages/hub/src/drive.ts')) as Obj;
  expect(typeof drive['replicaLease'], 'the hub exports replicaLease(machine?) beside Replicas (README: The surface)').toBe('function');
  return (await drive['replicaLease'](machine)) as Obj;
}

export async function openStage(machine: Machine | undefined, plant?: string): Promise<Stage> {
  driveBin('debug');
  const { openRecord } = await import('../../../packages/record/src/index.ts');
  const { openLeases } = await import('../../../packages/leases/src/index.ts');
  const { Replicas } = (await import('../../../packages/hub/src/drive.ts')) as Obj;
  const dir = tempDir('5877');
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const leases = (await openLeases({ record, now: Date.now })) as unknown as Obj;
  await leases['declare']('core', await replicaLeaseOf(machine));
  const replicas = new Replicas({ folder: join(dir, 'replicas'), now: Date.now, leases: () => leases, plant }) as Obj;
  const calls: Call[] = [];
  const session = async (name: string): Promise<Obj> => {
    const play = async (c: Obj): Promise<Obj> => {
      const { piece, ...run } = c;
      const body = typeof piece === 'string' && piece.includes('@') ? { piece: pieceOf(piece) } : piece === undefined ? {} : { piece };
      const start = performance.now();
      const reply = (await replicas['play']({ ...run, ...body, session: name })) as Obj;
      calls.push({ session: name, seed: run['seed'], bot: run['bot'] !== undefined, frames: Array.isArray(run['frames']) ? run['frames'].length : 0, start, end: performance.now(), reply });
      return reply;
    };
    return (await openHub({ hub: play } as unknown as Pool)).host as Obj;
  };
  return { leases, replicas, calls, session };
}

export async function platformerInput(more: Obj = {}): Promise<Obj> {
  const at = keep({ course: GAP_COURSE });
  return courseInput(at, await lockedSide(GAP_COURSE), { bots: [jumper(JITTER, Object.keys(GAP_COURSE.regions))], runs: RUNS, ...more });
}

export async function playtestIn(host: Obj, input: Obj): Promise<Result & { at_once?: unknown; runs?: Obj[] }> {
  return (await runCheck({ host }, playtestSpec(input))) as Result & { at_once?: unknown; runs?: Obj[] };
}

const cache = new Map<string, Promise<{ r: Result & { at_once?: unknown; runs?: Obj[] }; s: Stage }>>();
export function platformerAt(machine: Machine, plant?: string): Promise<{ r: Result & { at_once?: unknown; runs?: Obj[] }; s: Stage }> {
  const key = JSON.stringify([machine, plant ?? '']);
  if (!cache.has(key)) cache.set(key, (async () => {
    const s = await openStage(machine, plant);
    const r = await playtestIn(await s.session('one'), await platformerInput());
    return { r, s };
  })());
  return cache.get(key)!;
}

export function mostAtOnce(calls: readonly Call[], session?: string): number {
  const mine = calls.filter((c) => session === undefined || c.session === session);
  return Math.max(0, ...mine.map((c) => mine.filter((d) => d.start <= c.start && c.start < d.end).length));
}

export function runsOf(r: Result & { runs?: Obj[] }, what: string): Obj[] {
  expect(Array.isArray(r.runs), `${what}: the result lists its runs: ${shown(r)}`).toBe(true);
  expect(r.runs!.length, `${what}: the result lists twenty runs: ${shown(r)}`).toBe(RUNS);
  return r.runs!;
}

export function runsDiffering(a: readonly Obj[], b: readonly Obj[]): string[] {
  const keyed = new Map(b.map((x) => [String(x['test']), x]));
  return a.flatMap((x) => {
    const y = keyed.get(String(x['test']));
    if (!y) return [`${String(x['test'])} (seed ${String(x['seed'])}) is missing at the other count`];
    const differ = (['track', 'outcome', 'replay'] as const).filter((k) => canon(x[k]) !== canon(y[k]));
    return differ.length ? [`${String(x['test'])} (seed ${String(x['seed'])}) differs in its ${differ.join(', ')}: ${canon(differ.map((k) => x[k]))} against ${canon(differ.map((k) => y[k]))}`] : [];
  });
}

export function longestWait(calls: readonly Call[], session: string, other: string, asked: number): number {
  const mine = calls.filter((c) => c.session === session);
  const theirs = calls.filter((c) => c.session === other);
  if (!mine.length) return Infinity;
  const until = Math.max(...mine.map((c) => c.end));
  const edges = [asked, until, ...calls.flatMap((c) => [c.start, c.end])].filter((t) => t >= asked && t <= until).sort((x, y) => x - y);
  let longest = 0;
  let from: number | undefined;
  for (let i = 0; i + 1 < edges.length; i++) {
    const t = (edges[i]! + edges[i + 1]!) / 2;
    const idle = !mine.some((c) => c.start <= t && t < c.end) && theirs.some((c) => c.start <= t && t < c.end);
    if (idle) from ??= edges[i]!;
    else if (from !== undefined) { longest = Math.max(longest, edges[i]! - from); from = undefined; }
  }
  if (from !== undefined) longest = Math.max(longest, until - from);
  return longest;
}

export const runLength = (calls: readonly Call[]): number => Math.max(0, ...calls.filter((c) => c.bot).map((c) => c.end - c.start));

export function driveChildren(): number[] {
  return spawnSync('ps', ['-A', '-o', 'pid=,ppid=,comm='], { encoding: 'utf8' }).stdout.split('\n')
    .map((l) => l.trim().split(/\s+/, 3)).filter(([, ppid, comm]) => Number(ppid) === process.pid && /deep-drive$/.test(comm ?? '')).map(([pid]) => Number(pid));
}

export function gpuClientsOf(pid: number): string[] {
  if (process.platform === 'linux') {
    try {
      return readdirSync(`/proc/${pid}/fd`).flatMap((fd) => { try { return [readlinkSync(`/proc/${pid}/fd/${fd}`)]; } catch { return []; } }).filter((p) => /^\/dev\/(dri\/|nvidia|kfd)/.test(p));
    } catch { return []; }
  }
  if (process.platform === 'darwin') {
    return spawnSync('ioreg', ['-r', '-c', 'IOAccelerator', '-l', '-w0'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).stdout.split('\n').filter((l) => l.includes(`"IOUserClientCreator" = "pid ${pid},`));
  }
  throw Error(`BLOCKED: no reading of a process's GPU clients on ${process.platform}`);
}

export interface Sampled { reply: Obj; gpuClients: string[]; gpuLeases: Obj[]; replicaLeases: number }
export async function sampledPlay(s: Stage, run: Obj): Promise<Sampled> {
  const gpuClients = new Set<string>();
  const gpuLeases: Obj[] = [];
  let replicaLeases = 0;
  let done = false;
  const sample = async (): Promise<void> => {
    while (!done) {
      for (const pid of driveChildren()) for (const c of gpuClientsOf(pid)) gpuClients.add(`${pid}: ${c}`);
      const views = (await s.leases['leases']()) as Obj[];
      for (const v of views) if (/gpu/i.test(String(v['lease']?.['resource']?.['kind']))) gpuLeases.push(v['lease']);
      replicaLeases = Math.max(replicaLeases, views.filter((v) => v['lease']?.['resource']?.['kind'] === 'replica').length);
      await new Promise((r) => setTimeout(r, 10));
    }
  };
  const sampling = sample();
  try {
    const { piece, ...rest } = run;
    const reply = (await s.replicas['play']({ ...rest, piece: pieceOf(String(piece)) })) as Obj;
    return { reply, gpuClients: [...gpuClients], gpuLeases, replicaLeases };
  } finally {
    done = true;
    await sampling;
  }
}

export const platformerPiece = (): string => keep({ course: GAP_COURSE });
export const plainRun = (frames: number[]): Obj => ({ piece: platformerPiece(), seed: SEED, span: { steps: 600 }, track: [], values: [], frames });
