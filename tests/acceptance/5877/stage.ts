import { execFileSync, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, readlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect, vi } from 'vitest';
import { blocked, canon, sha256, tempDir, type Obj } from '../184/helpers.ts';
import { DOC, PLAYTEST_DIR, PLAYTEST_ID, pieceOf, playtestSpec, show } from '../556/helpers.ts';
import type { CheckResult } from '../../../packages/conformance/src/index.ts';

export { courseInput, keep, lockedSide } from '../1069/stage.ts';
export { GAP_COURSE, SPAN, WIDE_COURSE } from '../1069/fixtures.ts';
export { TIMEOUT, logicBin, prebuild } from '../1069/helpers.ts';
export { inconclusive, show } from '../556/helpers.ts';

export const DEADLINE = 3_600_000;
export const PLANT = { replicaIndexSeed: 'replica-index-seed', oneSessionTakesEveryReplica: 'lease-grants-one-session-every-replica' } as const;
export const ROOMY_MB = 100_000;

export type Result = CheckResult & { runs?: Obj[]; at_once?: number };
export interface Played { doc: string; seed: number; bot: boolean; frames: number; steps: number; ok: boolean; begun: number; ended: number; ms: number; track: string; values: string }
export interface Spawned { pid: number; gpu: string[][] }
export interface Machine { cores?: number; freeMb?: number; plant?: string }
export interface Stage { host: Obj; replicas: Obj; record: Obj; plays: Played[]; spawned: Spawned[]; most: () => number; seq: () => number }

const closers: (() => Promise<void>)[] = [];
afterAll(async () => { for (const close of closers.splice(0)) await close().catch(() => undefined); }, 120_000);

export function gpuClientsOf(pid: number): string[] {
  if (process.platform === 'linux') {
    const fds = `/proc/${pid}/fd`;
    if (!existsSync(fds)) return blocked(`the replica ${pid} had exited before its GPU clients were read`);
    return readdirSync(fds).map((fd) => { try { return readlinkSync(join(fds, fd)); } catch { return ''; } }).filter((p) => /^\/dev\/(dri\/|nvidia|kfd)/.test(p));
  }
  if (process.platform === 'darwin') {
    try { process.kill(pid, 0); } catch { return blocked(`the replica ${pid} had exited before its GPU clients were read`); }
    let node = '';
    const found: string[] = [];
    for (const line of execFileSync('ioreg', ['-l', '-w0'], { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 }).split('\n')) {
      const opened = /\+-o (\S+)/.exec(line);
      if (opened) node = opened[1]!;
      else if (line.includes('"IOUserClientCreator"') && line.includes(`"pid ${pid},`) && /AGX|IOGPU|Accelerator|Metal/i.test(node)) found.push(node);
    }
    return found;
  }
  return blocked(`this suite reads a process's GPU clients on Linux and macOS, not ${process.platform}`);
}

function watchedSpawn<F extends (...args: never[]) => ChildProcess>(spawn: F, into: Spawned[]): F {
  return ((...args: Parameters<F>) => {
    const child = spawn(...args);
    if (String(args[0]).endsWith('deep-drive') && child.pid) {
      const seen: Spawned = { pid: child.pid, gpu: [] };
      into.push(seen);
      let text = '';
      child.stdout?.on('data', (d: Buffer | string) => {
        text += String(d);
        while (text.includes('\n')) {
          text = text.slice(text.indexOf('\n') + 1);
          seen.gpu.push(gpuClientsOf(seen.pid));
        }
      });
    }
    return child;
  }) as F;
}

function setMachine(m: Machine, dir: string): void {
  for (const name of ['DEEP_HUB_TEST_CORES', 'DEEP_HUB_TEST_MEM_MB', 'DEEP_TEST_MEMORY_AVAILABLE_FILE']) delete process.env[name];
  if (m.cores !== undefined) process.env['DEEP_HUB_TEST_CORES'] = String(m.cores);
  if (m.freeMb !== undefined) {
    const file = join(dir, 'free-mb');
    writeFileSync(file, String(m.freeMb));
    process.env['DEEP_HUB_TEST_MEM_MB'] = String(m.freeMb);
    process.env['DEEP_TEST_MEMORY_AVAILABLE_FILE'] = file;
  }
}

export async function openStage(m: Machine): Promise<Stage> {
  const dir = tempDir('h5877');
  setMachine(m, dir);
  const spawned: Spawned[] = [];
  vi.resetModules();
  vi.doMock('node:child_process', async (load: () => Promise<typeof import('node:child_process')>) => {
    const real = await load();
    const spawn = watchedSpawn(real.spawn as never, spawned);
    return { ...real, spawn, default: { ...real, spawn } };
  });
  const { CORES } = await import('../../../packages/hub/src/hub-shared.ts');
  const { Replicas, REPLICA_LEASE } = await import('../../../packages/hub/src/drive.ts');
  const { openLeases, MEM_KEPT_MB } = await import('../../../packages/leases/src/index.ts');
  const { openRecord } = await import('../../../packages/record/src/index.ts');
  const { openAsks } = await import('../../../packages/asks/src/index.ts');
  const { openSupervisor } = await import('../../../packages/supervisor/src/index.ts');
  const hostEntry = await import('../../../packages/extension-host/src/index.ts');
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const leases = await openLeases({
    record, now: Date.now, cores: CORES, ...(m.freeMb !== undefined ? { memory: (m.freeMb + MEM_KEPT_MB) * 2 ** 20 } : {}), ...(m.plant ? { plant: m.plant as never } : {}),
  });
  await leases.declare('core', REPLICA_LEASE);
  const replicas = new Replicas({ folder: join(dir, 'replicas'), now: Date.now, leases: () => leases, plant: m.plant as never });
  const plays: Played[] = [];
  let seq = 0;
  let inFlight = 0;
  let most = 0;
  const replica = async (c: Obj): Promise<Obj> => {
    const { call: _call, piece, ...run } = c;
    const begun = ++seq;
    const t0 = performance.now();
    inFlight += 1;
    most = Math.max(most, inFlight);
    try {
      const reply = (await replicas.play({ ...run, piece: pieceOf(String(piece)) })) as Obj;
      plays.push({
        doc: String(piece), seed: Number(run['seed']), bot: run['bot'] !== undefined, frames: Array.isArray(run['frames']) ? run['frames'].length : 0, steps: Number(reply['steps'] ?? 0),
        ok: reply['ok'] === true, begun, ended: ++seq, ms: performance.now() - t0, track: String(reply['track'] ?? ''), values: sha256(canon(reply['values'] ?? null)),
      });
      return reply;
    } finally {
      inFlight -= 1;
    }
  };
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  const trust = await hostEntry.openTrust({ record, now: Date.now });
  const manifest = JSON.parse(readFileSync(join(PLAYTEST_DIR, 'deepbuild.json'), 'utf8')) as Obj;
  const release = [{ id: PLAYTEST_ID, version: String(manifest['version']), digest: hostEntry.packageDigest(PLAYTEST_DIR) }];
  const host = (await hostEntry.openExtensionHost({
    record, asks, supervisor: sup, trust, home: join(dir, 'deepbuild'), release, now: Date.now, replica, leases,
  } as unknown as Parameters<typeof hostEntry.openExtensionHost>[0])) as unknown as Obj;
  closers.push(async () => { await host['close']().catch(() => undefined); await sup.close().catch(() => undefined); await record.close().catch(() => undefined); });
  await host['ready']();
  const installed = await host['install']({ from: PLAYTEST_DIR, builtBy: null, grant: { docs: Object.values(DOC) } });
  const load = await host['load'](installed);
  expect(load.status, `${PLAYTEST_ID} loads in the hub: ${show(load)}`).toBe('loaded');
  return { host, replicas, record, plays, spawned, most: () => most, seq: () => seq };
}

export async function playsHere(s: Stage, at: string): Promise<void> {
  const reply = (await s.replicas['play']({ piece: pieceOf(at), seed: 1, span: { steps: 1 }, values: [], frames: [] })) as Obj;
  if (reply['ok'] !== true) blocked(`the replica plays nothing on this machine (${process.platform}): ${show(reply['error'] ?? reply, 600)}`);
}

export const playtest = async (s: Stage, input: Obj): Promise<Result> =>
  (await s.host['runCheck']('playtest', playtestSpec(input), { checkout: tempDir('c5877'), deadline: DEADLINE })) as Result;

export function resultsByRun(r: Result, s: Stage, at: string): Map<string, string> {
  expect(Array.isArray(r.runs), `the playtest's result lists its runs: ${show(r, 800)}`).toBe(true);
  return new Map(r.runs!.map((run) => [String(run['test']), sha256(canon({
    seed: run['seed'], track: run['track'], outcome: run['outcome'], replay: run['replay'],
    values: s.plays.filter((p) => p.doc === at && p.seed === Number(run['seed']) && p.steps > 0).map((p) => `${p.bot}:${p.track}:${p.values}`).sort(),
  }))]));
}

export function runsThatDiffer(base: Map<string, string>, other: Map<string, string>): string[] {
  return [...new Set([...base.keys(), ...other.keys()])].filter((test) => base.get(test) !== other.get(test))
    .map((test) => `run ${test}: ${base.get(test) ?? 'missing'} at one at once, ${other.get(test) ?? 'missing'} here`);
}

export function longWaits(plays: Played[], who: string, other: string, asked: number): string[] {
  const mine = plays.filter((p) => p.doc === who).sort((a, b) => a.begun - b.begun);
  const theirs = plays.filter((p) => p.doc === other && p.steps > 0);
  const waits: string[] = [];
  let reach = asked;
  for (const p of mine) {
    const whole = theirs.find((q) => q.begun > reach && q.ended < p.begun);
    if (p.begun > reach && whole) waits.push(`${who} waited from event ${reach} to ${p.begun} with no replica while ${other} played a whole run, seed ${whole.seed}`);
    reach = Math.max(reach, p.ended);
  }
  return waits;
}
