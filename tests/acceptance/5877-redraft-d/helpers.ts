import { readdirSync, readlinkSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, vi } from 'vitest';
import { DOC, pieceOf, playtestSpec, runCheck, shown, type Hub, type Obj, type Result } from '../556/helpers.ts';
import { canon, driveBin, tempDir } from '../184/helpers.ts';
import { GAP_COURSE, WIDE_COURSE, jumper, type Course } from '../1069/fixtures.ts';
import { courseInput, keep, lockedSide } from '../1069/stage.ts';
import { PLAYTEST_DIR } from '../556/helpers.ts';

export { canon, driveBin, shown, type Obj, type Result };

export const TIMEOUT = 3_600_000;
export const REPLICA_MB = 500;

export interface Machine { cores: number; freeMb: number }
export const MACHINE = {
  one: { cores: 3, freeMb: 64_000 },
  four: { cores: 6, freeMb: 64_000 },
  twenty: { cores: 22, freeMb: 64_000 },
  fourPerformanceCores: { cores: 4, freeMb: 64_000 },
  memoryForThree: { cores: 22, freeMb: 3 * REPLICA_MB + 100 },
} as const;

export interface Played { piece: string; kind: 'start' | 'end'; ok?: boolean; steps?: number; ms?: number }
export interface Stage { hub: Hub; bound: number; log: Played[]; most: number; granted: () => Promise<string[]> }

function readMachine(m: Machine): void {
  const file = join(tempDir('mem5877'), 'available-mb');
  writeFileSync(file, `${m.freeMb}\n`);
  process.env.DEEP_HUB_TEST_CORES = String(m.cores);
  process.env.DEEP_TEST_MEMORY_AVAILABLE_FILE = file;
  vi.resetModules();
}

export async function replicaBound(m: Machine): Promise<number> {
  readMachine(m);
  const drive = await import('../../../packages/hub/src/drive.ts');
  const pool = /^pool\((\d+)\)$/.exec(drive.REPLICA_LEASE.match);
  expect(pool, `the replica lease is a pool: ${drive.REPLICA_LEASE.match}`).not.toBeNull();
  return Number(pool![1]);
}

export async function openStage(m: Machine, plant?: string): Promise<Stage> {
  driveBin('debug');
  const bound = await replicaBound(m);
  const drive = await import('../../../packages/hub/src/drive.ts');
  const { openLeases } = await import('../../../packages/leases/src/index.ts');
  const hostEntry = await import('../../../packages/extension-host/src/index.ts');
  const { openRecord } = await import('../../../packages/record/src/index.ts');
  const { openAsks } = await import('../../../packages/asks/src/index.ts');
  const { openSupervisor } = await import('../../../packages/supervisor/src/index.ts');
  const dir = tempDir('hub5877');
  const home = join(dir, 'deepbuild');
  mkdirSync(home, { recursive: true });
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const leases = await openLeases({ record, now: Date.now, cores: m.cores });
  await leases.declare('core', drive.REPLICA_LEASE);
  const kinds: string[] = [];
  const table = new Proxy(leases, {
    get(target, key, receiver) {
      if (key !== 'lease') return Reflect.get(target, key, receiver);
      return async (...args: Parameters<typeof leases.lease>) => {
        const got = await target.lease(...args);
        if (got.status === 'granted') kinds.push(got.lease.resource.kind);
        return got;
      };
    },
  });
  const replicas = new drive.Replicas({ folder: join(dir, 'replicas'), now: Date.now, leases: () => table, plant: plant as never });
  const log: Played[] = [];
  const stage: Stage = { hub: { host: {} }, bound, log, most: 0, granted: async () => kinds };
  let inFlight = 0;
  const replica = async (c: Obj): Promise<Obj> => {
    const { call: _call, piece, ...run } = c;
    inFlight += 1;
    stage.most = Math.max(stage.most, inFlight);
    log.push({ piece: String(piece), kind: 'start' });
    const start = performance.now(); // deadline: a play's wall time feeds only the reference Mac's steps-a-second reading
    try {
      const reply = await replicas.play({ ...run, piece: pieceOf(String(piece)) });
      log.push({ piece: String(piece), kind: 'end', ok: reply['ok'] === true, steps: Number(reply['steps'] ?? 0), ms: performance.now() - start }); // deadline: as above
      return reply;
    } finally {
      inFlight -= 1;
    }
  };
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  const trust = await hostEntry.openTrust({ record, now: Date.now });
  const m556 = JSON.parse(readFileSync(join(PLAYTEST_DIR, 'deepbuild.json'), 'utf8')) as Obj;
  const release = [{ id: 'deepbuild/playtest', version: String(m556['version']), digest: hostEntry.packageDigest(PLAYTEST_DIR) }];
  const host = await hostEntry.openExtensionHost({
    record, asks, supervisor, trust, home, release, now: Date.now, leases: table, replica, ...(plant ? { plant } : {}),
  } as unknown as Parameters<typeof hostEntry.openExtensionHost>[0]) as unknown as Obj;
  await host['ready']();
  const installed = await host['install']({ from: PLAYTEST_DIR, builtBy: null, grant: { docs: Object.values(DOC) } });
  expect((await host['check'](installed)).passed, 'the playtest extension passes conformance').toBe(true);
  const load = await host['load'](installed);
  expect(load.status, `the playtest extension loads: ${JSON.stringify(load).slice(0, 400)}`).toBe('loaded');
  stage.hub = { host };
  return stage;
}

export async function platformerInput(course: Course = GAP_COURSE, more: Obj = {}): Promise<Obj> {
  const at = keep({ course });
  return courseInput(at, await lockedSide(course), { bots: [jumper(15, Object.keys(course.regions))], runs: 20, ...more });
}
export const otherPlatformerInput = (more: Obj = {}): Promise<Obj> => platformerInput(WIDE_COURSE, more);

export const playtest = (s: Stage, input: Obj): Promise<Result> => runCheck(s.hub, playtestSpec(input));

export interface RunShown { test: string; seed: number; track: string; outcome: unknown; replay: string }
export const runsOf = (r: Result): RunShown[] => ((r as Obj)['runs'] as RunShown[] | undefined) ?? [];
export const atOnceOf = (r: Result): unknown => (r as Obj)['at_once'];

export function differingRuns(a: Result, b: Result): string[] {
  const [x, y] = [runsOf(a), runsOf(b)];
  const hashed = (run: RunShown | undefined): string => canon(run && { test: run.test, seed: run.seed, track: run.track, outcome: run.outcome, replay: run.replay });
  return Array.from({ length: Math.max(x.length, y.length) }, (_, i) => i)
    .filter((i) => hashed(x[i]) !== hashed(y[i]))
    .map((i) => `${x[i]?.test ?? y[i]?.test}: track ${x[i]?.track} vs ${y[i]?.track}, replay ${x[i]?.replay} vs ${y[i]?.replay}`);
}

export function twentyRunsJudged(r: Result): void {
  expect(runsOf(r).length, `twenty runs, each with its track, outcome and replay: ${shown(r)}`).toBe(20);
  for (const run of runsOf(r)) expect(run.track && run.replay, `${run.test} has a track and a replay hash`).toMatch(/^[0-9a-f]{64}$/);
}

export function longestWait(log: Played[], waiter: string, holder: string, perRun = 2): { ends: number; message: string } {
  const last = log.map((p) => p.piece === waiter && p.kind === 'end').lastIndexOf(true);
  let holding = 0;
  let stretch = 0;
  let most = 0;
  log.slice(0, last + 1).forEach((p) => {
    if (p.piece === waiter) holding += p.kind === 'start' ? 1 : -1;
    if (p.piece === waiter && p.kind === 'start') stretch = 0;
    if (p.piece === holder && p.kind === 'end' && holding === 0) most = Math.max(most, (stretch += 1));
  });
  return { ends: most, message: `the playtest of ${waiter} waited with no replica while ${most} plays of ${holder} ended, more than one run's length (${perRun} plays a replica)` };
}

export function gpuClients(pid: number): string[] {
  if (process.platform === 'linux') {
    return readdirSync(`/proc/${pid}/fd`).map((fd) => { try { return readlinkSync(`/proc/${pid}/fd/${fd}`); } catch { return ''; } }).filter((to) => /^\/dev\/(dri\/|nvidia)/.test(to));
  }
  const ioreg = spawnSync('ioreg', ['-r', '-c', 'IOGPUDeviceUserClient', '-l', '-w0'], { encoding: 'utf8' }).stdout;
  return ioreg.split('\n').filter((line) => line.includes(`"IOUserClientCreator" = "pid ${pid},`));
}
