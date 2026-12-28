import { readdirSync, readlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { vi } from 'vitest';
import { canon, driveBin, inconclusive, sha256, show, tempDir, type Obj } from '../184/helpers.ts';
import { openHub, pieceOf, playtestSpec, runCheck, type Hub, type Result } from '../556/helpers.ts';
import { GAP_COURSE, JITTER, jumper } from '../1069/fixtures.ts';
import { courseInput, keep, lockedSide } from '../1069/stage.ts';

export { inconclusive, show, type Obj, type Result };

export const RUNS = 20;
export const REPLICA_MB = 500;
export const PLANTED_RUN = 'run-seeds-from-replica-index';
export const PLANTED_LEASE = 'replica-lease-grants-one-session-every-replica';

export interface Reading { cores: number; freeMb: number; plant?: string }
export interface Machine { reading: Reading; bound: number; replicas: { play(call: Obj): Promise<Obj> }; records(): Promise<Obj[]> }
export interface Played { session: string; call: Obj; reply: Obj; entered: number; returned: number; wallMs: number }
export interface Side { hub: Hub; session: string }

let order = 0;
const tick = (): number => ++order;
export const log: Played[] = [];
const unrunnable: string[] = [];
let builtDrive = false;

export const boundOf = (kind: Obj): number => Number(/^pool\((\d+)\)$/.exec(String(kind['match']))?.[1] ?? Number.NaN);

export async function machine(reading: Reading): Promise<Machine> {
  if (!builtDrive) { driveBin('debug'); builtDrive = true; }
  const dir = tempDir('m5877');
  const memFile = join(dir, 'available-mb');
  writeFileSync(memFile, `${reading.freeMb}\n`);
  process.env['DEEP_HUB_TEST_CORES'] = String(reading.cores);
  process.env['DEEP_TEST_MEMORY_AVAILABLE_FILE'] = memFile;
  vi.resetModules();
  const drive = await import('../../../packages/hub/src/drive.ts');
  const { openLeases } = await import('../../../packages/leases/src/index.ts');
  const { leaseKinds } = await import('../../../packages/env-local/src/index.ts');
  const { openRecord } = await import('../../../packages/record/src/index.ts');
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const leases = await openLeases({ record, now: Date.now, cores: reading.cores, ...(reading.plant ? { plant: reading.plant } : {}) } as Parameters<typeof openLeases>[0]);
  for (const kind of leaseKinds) await leases.declare('env-local', kind);
  const given = drive.REPLICA_LEASE as unknown;
  const kind = (typeof given === 'function' ? await (given as () => unknown)() : given) as Parameters<typeof leases.declare>[1];
  await leases.declare('core', kind);
  const replicas = new drive.Replicas({ folder: join(dir, 'replicas'), now: Date.now, leases: () => leases, plant: reading.plant } as ConstructorParameters<typeof drive.Replicas>[0]);
  const records = async (): Promise<Obj[]> => (await record.read({ after: 0, limit: 100_000 })) as unknown as Obj[];
  return { reading, bound: boundOf(kind as unknown as Obj), replicas: replicas as unknown as Machine['replicas'], records };
}

export async function side(m: Machine, session: string): Promise<Side> {
  const replica = async (c: Obj): Promise<Obj> => {
    const { call: _call, piece, ...run } = c;
    const entered = tick();
    if (run['bot'] !== undefined && Number((run['span'] as Obj | undefined)?.['steps'] ?? 1) > 0) firstRunOf(session).enter();
    const started = performance.now();
    let reply: Obj;
    try {
      reply = await m.replicas.play({ ...run, piece: pieceOf(String(piece)), session });
    } catch (e) {
      reply = { ok: false, error: { code: 'unavailable', message: String((e as Error)?.message ?? e) } };
    }
    const error = reply['error'] as Obj | undefined;
    if (reply['ok'] !== true && error?.['code'] === 'unavailable') unrunnable.push(String(error['message']).slice(0, 400));
    log.push({ session, call: run, reply, entered, returned: tick(), wallMs: performance.now() - started });
    return reply;
  };
  return { hub: await openHub({ hub: replica } as unknown as Parameters<typeof openHub>[0]), session };
}

export async function platformerInput(more: Obj = {}): Promise<Obj> {
  const at = keep({ course: GAP_COURSE });
  const play = await lockedSide(GAP_COURSE);
  const regions = Object.keys(play['side']['regions']);
  return courseInput(at, play, { bots: [jumper(JITTER, regions)], runs: RUNS, ...more });
}

export async function playtest(s: Side, input: Obj): Promise<Result & Obj> {
  const r = (await runCheck(s.hub, playtestSpec(input))) as Result & Obj;
  if (unrunnable.length) inconclusive(`no replica played on ${process.platform}: ${unrunnable[0]}`);
  return r;
}

export function runHashes(r: Result & Obj): Map<string, string> {
  const runs = (r['runs'] as Obj[] | undefined) ?? [];
  return new Map(runs.map((x) => [String(x['test']), sha256(canon({ track: x['track'], outcome: x['outcome'], replay: x['replay'] }))]));
}

export function differingRuns(a: Map<string, string>, b: Map<string, string>): string[] {
  const names = [...new Set([...a.keys(), ...b.keys()])].sort();
  return names.filter((n) => a.get(n) !== b.get(n));
}

export function waitsOvertaken(waiter: string, holder: string, asked: number): string[] {
  const firstServed = Math.min(...log.filter((p) => p.session === waiter).map((p) => p.returned));
  return log
    .filter((p) => p.session === holder && p.call['bot'] !== undefined && Number(p.reply['steps']) > 0 && p.entered > asked && p.returned < firstServed)
    .map((p) => `session ${waiter} waited from its ask while session ${holder} was granted and played its run at seed ${String(p.call['seed'])}`);
}

export const mark = tick;

const firstRuns = new Map<string, { entered: Promise<void>; enter: () => void }>();
function firstRunOf(session: string): { entered: Promise<void>; enter: () => void } {
  let got = firstRuns.get(session);
  if (!got) {
    let enter = (): void => undefined;
    const entered = new Promise<void>((done) => { enter = done; });
    got = { entered, enter };
    firstRuns.set(session, got);
  }
  return got;
}
export const runEntered = (session: string): Promise<void> => firstRunOf(session).entered;

export function gpuClients(pid: number): string[] {
  if (process.platform === 'linux') {
    const fds = join('/proc', String(pid), 'fd');
    return readdirSync(fds).map((fd) => { try { return readlinkSync(join(fds, fd)); } catch { return ''; } }).filter((l) => /^\/dev\/(dri\/|nvidia|kfd)/.test(l));
  }
  if (process.platform === 'darwin') {
    const out = spawnSync('ioreg', ['-l', '-w0', '-r', '-c', 'IOAccelerator'], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }).stdout;
    return out.split('\n').filter((l) => l.includes('IOUserClientCreator') && new RegExp(`"pid ${pid},`).test(l));
  }
  return inconclusive(`this suite reads a process's GPU clients on Linux and macOS only, not ${process.platform}`);
}

export const shown = (r: Result & Obj): string => `${r.outcome}, at_once ${show(r['at_once'])}, testsRun ${r.testsRun}; ${r.failures.map((f) => `[${f.test}] ${f.message}`).join(' | ').slice(0, 1500)}`;
