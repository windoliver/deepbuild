import { execFile, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { promisify } from 'node:util';
import { afterAll, expect, vi } from 'vitest';
import { assemble, canon, mazeWat, PLAYTEST_DIR, PLAYTEST_ID, REPO, said, shown, type Obj, type Program } from '../184-redraft-3442-maze/helpers.ts';
import type { LeaseTable } from '../../../packages/leases/src/index.ts';

export { canon, said, shown, type Obj };

export const RUNS = 20;
export const SEED = 5877;
export const SPAN_S = 120;
export const REPLICA_MB = 500;
export const DOC = '01JD5877C00000000000000001';

export interface Machine { cores: number; freeMb: number }
export const boundOf = (m: Machine): number => Math.max(1, Math.min(m.cores - 2, Math.floor(m.freeMb / REPLICA_MB)));
export const ONE_AT_ONCE: Machine = { cores: 3, freeMb: 100_000 };
export const FOUR_AT_ONCE: Machine = { cores: 6, freeMb: 100_000 };
export const TWENTY_AT_ONCE: Machine = { cores: 22, freeMb: 100_000 };
export const FOUR_PERFORMANCE_CORES: Machine = { cores: 4, freeMb: 100_000 };
export const MEMORY_FOR_THREE: Machine = { cores: 22, freeMb: 3 * REPLICA_MB + 200 };

export type Plant = 'seeds-from-replica-index' | 'grants-one-session-every-replica';
export interface LeaseStep { session: number; kind: string; what: 'asked' | 'granted' | 'refused' | 'released'; lease?: string }
export interface Played { session: number; seed: number; frames: unknown; steps: number; ms: number; ok: boolean }
export type Result = Obj & { outcome: string; testsRun: number; failures: { test: string; message: string }[]; runs: Obj[]; at_once?: number };

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };
export const inconclusive = (why: string): never => { throw Error(`INCONCLUSIVE: ${why}; this is not a pass`); };
const tempDir = (tag: string): string => mkdtempSync(join(tmpdir(), `dd5877c-${tag}-`));
const run = promisify(execFile);

let drive: Promise<string> | undefined;
export function checkoutDrive(): Promise<string> {
  drive ??= run('cargo', ['build', '--locked', '-p', 'deep-replica', '--bin', 'deep-drive'], { cwd: REPO, maxBuffer: 256 * 1024 * 1024 })
    .then(() => join(REPO, 'target', 'debug', 'deep-drive'), (e: Error & { stderr?: string }) => blocked(`deep-drive doesn't build on ${process.platform}: ${String(e.stderr ?? e.message).slice(-1500)}`));
  return drive;
}

let maze: Promise<Program> | undefined;
const mazeProgram = (): Promise<Program> => (maze ??= assemble('maze', mazeWat()));
const mazeDocument = (p: Program): Obj => ({
  seed: SEED,
  budget: { class: 'work_product' },
  controls: { arrow: { kind: 'slider', range: [0, 3], increment: 1, default: 0 } },
  items: { maze: { kind: 'logic@1', params: { program: p.sha, step_rate: 60, reads: ['arrow'], writes: { pos: { type: 'i32', count: 2 }, won: { type: 'i32' } } } } },
});
export const POLICY = { policy: { pick: { arrow: { from: [0, 1, 2, 3], every: 0.25 } } } };
export const mazeInput = (runs = RUNS): Obj => ({ piece: `${DOC}@1`, bots: [POLICY], runs, seed: SEED, span: SPAN_S });

const closers: (() => Promise<void>)[] = [];
afterAll(async () => { for (const close of closers.splice(0)) await close().catch(() => undefined); }, 120_000);

function recordingLeases(table: LeaseTable, session: number, steps: LeaseStep[], held: (kind: string) => Promise<void>): LeaseTable {
  const done = (kind: string, r: Obj): void => {
    steps.push(r.status === 'granted' ? { session, kind, what: 'granted', lease: String(r.lease?.id ?? '') } : { session, kind, what: 'refused' });
  };
  return {
    declare: (plugin, kind, free) => table.declare(plugin, kind, free),
    kinds: () => table.kinds(),
    tick: () => table.tick(),
    leases: () => table.leases(),
    lease: async (caller, resource, mode, units) => {
      steps.push({ session, kind: resource.kind, what: 'asked' });
      await held(resource.kind);
      const r = await table.lease(caller, resource, mode, units);
      done(resource.kind, r as unknown as Obj);
      return r;
    },
    ask: async (caller, needs) => {
      for (const n of needs) steps.push({ session, kind: String((n as Obj).kind), what: 'asked' });
      for (const n of needs) await held(String((n as Obj).kind));
      const r = await table.ask(caller, needs);
      for (const n of needs) steps.push(r.status === 'granted' ? { session, kind: String((n as Obj).kind), what: 'granted' } : { session, kind: String((n as Obj).kind), what: 'refused' });
      return r;
    },
    release: async (lease, proof) => {
      steps.push({ session, kind: '', what: 'released', lease });
      return table.release(lease, proof);
    },
  };
}

export interface Stage { replicaKind: string; steps: LeaseStep[]; plays: Played[]; play(session: number, run: Obj): Promise<Obj>; playtest(session: number, input: Obj): Promise<Result> }

export async function openStage(machine: Machine | 'this machine', o: { sessions?: number; plant?: Plant } = {}): Promise<Stage> {
  await checkoutDrive();
  const program = await mazeProgram();
  const dir = tempDir('stage');
  if (machine === 'this machine') {
    delete process.env['DEEP_HUB_TEST_CORES'];
    delete process.env['DEEP_TEST_MEMORY_AVAILABLE_FILE'];
  } else {
    const free = join(dir, 'available-mb');
    writeFileSync(free, `${machine.freeMb}\n`);
    process.env['DEEP_HUB_TEST_CORES'] = String(machine.cores);
    process.env['DEEP_TEST_MEMORY_AVAILABLE_FILE'] = free;
  }
  vi.resetModules();
  const hub = await import('../../../packages/hub/src/drive.ts');
  const { openLeases } = await import('../../../packages/leases/src/index.ts');
  const { openRecord } = await import('../../../packages/record/src/index.ts');
  const { openAsks } = await import('../../../packages/asks/src/index.ts');
  const { openSupervisor } = await import('../../../packages/supervisor/src/index.ts');
  const hostEntry = await import('../../../packages/extension-host/src/index.ts');

  const evidence = join(dir, 'evidence');
  mkdirSync(join(evidence, program.sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, program.sha.slice(0, 2), program.sha.slice(2)), program.bytes);
  const document = mazeDocument(program);

  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const table = await openLeases({ record, now: Date.now, ...(machine === 'this machine' ? {} : { cores: machine.cores }) });
  await table.declare('core', hub.REPLICA_LEASE);
  const replicaKind = hub.REPLICA_LEASE.name;
  const steps: LeaseStep[] = [];
  const plays: Played[] = [];
  const finished: (() => void)[] = [];
  const firstDone = new Promise<void>((done) => finished.push(done));
  const held = (session: number) => async (kind: string): Promise<void> => {
    if (o.plant === 'grants-one-session-every-replica' && session === 1 && kind === replicaKind) await firstDone;
  };

  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } } as never);
  const trust = await hostEntry.openTrust({ record, now: Date.now } as never);
  const manifest = JSON.parse(readFileSync(join(PLAYTEST_DIR, 'deepbuild.json'), 'utf8')) as Obj;
  const release = [{ id: PLAYTEST_ID, version: String(manifest['version']), digest: hostEntry.packageDigest(PLAYTEST_DIR) }];
  closers.push(async () => { await supervisor.close(); await record.close(); });

  const sessions = Array.from({ length: o.sessions ?? 1 }, (_, session) => {
    const leases = recordingLeases(table, session, steps, held(session));
    const replicas = new hub.Replicas({ folder: join(dir, `replicas-${session}`), now: Date.now, leases: () => leases, plant: undefined });
    const busy: boolean[] = [];
    const replica = async (c: Obj): Promise<Obj> => {
      const { call: _call, piece: _piece, ...call } = c;
      const index = busy.indexOf(false) < 0 ? busy.length : busy.indexOf(false);
      busy[index] = true;
      const seed = o.plant === 'seeds-from-replica-index' ? Number(call['seed']) + index : call['seed'];
      const start = performance.now();
      try {
        const reply = await replicas.play({ ...call, seed, document, evidence });
        plays.push({ session, seed: Number(call['seed']), frames: call['frames'], steps: Number(reply['steps'] ?? 0), ms: performance.now() - start, ok: reply['ok'] === true });
        return reply;
      } finally {
        busy[index] = false;
      }
    };
    return { replica, leases };
  });

  const hosts = await Promise.all(sessions.map(async (s, session) => {
    const home = join(dir, `home-${session}`);
    mkdirSync(home, { recursive: true });
    const host = (await hostEntry.openExtensionHost({ record, asks, supervisor, trust, home, release, now: Date.now, replica: s.replica, leases: s.leases } as never)) as unknown as Obj;
    closers.unshift(async () => { await host['close'](); });
    await host['ready']();
    const installed = await host['install']({ from: PLAYTEST_DIR, builtBy: null, grant: { docs: [DOC] } });
    const conformance = await host['check'](installed);
    expect(conformance.passed, `${PLAYTEST_ID} passes conformance: ${said(conformance, 2000)}`).toBe(true);
    const load = await host['load'](installed);
    expect(load.status === 'loaded' && load.place, `${PLAYTEST_ID} loads in the hub: ${said(load)}`).toBe('hub');
    return host;
  }));

  return {
    replicaKind, steps, plays,
    play: (session, call) => sessions[session]!.replica({ ...call, call: 'play', piece: `${DOC}@1` }),
    playtest: async (session, input) => {
      const spec = { kind: 'playtest', runner: 'deep.canvas.play', inputs: [], depth: 'journey', oracle: 'code', contract: null, play: input };
      try {
        return (await hosts[session]!['runCheck']('playtest', spec, { checkout: tempDir('checkout'), deadline: 3_000_000 })) as Result;
      } finally {
        if (session === 0) finished[0]!();
      }
    },
  };
}

export const runsByName = (r: Result): Map<string, string> =>
  new Map(r.runs.map((x) => [String(x['test']), canon({ seed: x['seed'], track: x['track'], outcome: x['outcome'], replay: x['replay'], frames: x['frames'] })]));

export function differingRuns(a: Result, b: Result): string[] {
  const left = runsByName(a);
  const right = runsByName(b);
  return [...new Set([...left.keys(), ...right.keys()])].filter((name) => left.get(name) !== right.get(name)).sort();
}

export function judgeEqualRuns(base: Result, other: Result, count: number): void {
  expect(other.testsRun, `${count} at once plays the ${RUNS} runs: ${shown(other as never)}`).toBe(RUNS);
  const differing = differingRuns(base, other);
  expect(differing, `at ${count} at once every run's track, outcome, replay and frames equal one at once's by hash; these differ: ${differing.join(', ')}`).toEqual([]);
}

export function mostHeld(steps: LeaseStep[], kind: string): number {
  const held = new Set<string>();
  let most = 0;
  for (const s of steps) {
    if (s.what === 'granted' && s.kind === kind && s.lease) held.add(s.lease);
    if (s.what === 'released' && s.lease) held.delete(s.lease);
    most = Math.max(most, held.size);
  }
  return most;
}

export function longestWait(steps: LeaseStep[], kind: string, waiter: number): number {
  let waiting = false;
  let others = 0;
  let longest = 0;
  for (const s of steps.filter((x) => x.kind === kind)) {
    if (s.session === waiter && s.what === 'asked' && !waiting) { waiting = true; others = 0; }
    if (s.session === waiter && s.what === 'granted') { longest = Math.max(longest, others); waiting = false; }
    if (s.session !== waiter && s.what === 'granted' && waiting) others++;
  }
  return waiting ? Math.max(longest, others) : longest;
}

export function judgeInTurn(steps: LeaseStep[], kind: string, bound: number): void {
  for (const waiter of [0, 1]) {
    const granted = longestWait(steps, kind, waiter);
    expect(granted, `session ${waiter} waited while session ${1 - waiter} was granted ${granted} replicas, more than one run's turn of the ${bound} the lease grants`).toBeLessThanOrEqual(bound);
  }
}

export interface DriveProcess { pid: number; call(line: Obj): Promise<Obj>; end(): void }
export async function startDrive(): Promise<DriveProcess> {
  const bin = await checkoutDrive();
  const dir = tempDir('drive');
  mkdirSync(join(dir, 'out'));
  const child = spawn(bin, ['--out', join(dir, 'out')], { cwd: REPO, env: { ...process.env, HOME: dir }, stdio: ['pipe', 'pipe', 'pipe'] });
  closers.push(async () => { if (child.exitCode === null) child.kill('SIGKILL'); });
  const waiting: ((line: Obj) => void)[] = [];
  createInterface({ input: child.stdout! }).on('line', (line) => waiting.shift()?.(JSON.parse(line) as Obj));
  child.on('exit', () => { for (const wake of waiting.splice(0)) wake({ exited: true }); });
  const next = (): Promise<Obj> => new Promise((resolve) => waiting.push(resolve));
  const ready = await next();
  if (ready['ready'] !== true) blocked(`deep-drive didn't say it was ready on ${process.platform}: ${said(ready)}`);
  return {
    pid: child.pid!,
    call: async (line) => { const reply = next(); child.stdin!.write(`${JSON.stringify(line)}\n`); return reply; },
    end: () => child.stdin!.end(),
  };
}

export async function mazePlay(seedOffset: number, frames: number[]): Promise<Obj> {
  const program = await mazeProgram();
  const evidence = tempDir('evidence');
  mkdirSync(join(evidence, program.sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, program.sha.slice(0, 2), program.sha.slice(2)), program.bytes);
  return { call: 'play', document: mazeDocument(program), evidence, seed: SEED + seedOffset, span: { steps: 600 }, bot: POLICY, values: [], frames };
}

export function gpuClients(pid: number): number {
  if (process.platform === 'darwin') {
    const out = spawnSync('ioreg', ['-l', '-w0', '-r', '-c', 'IOAccelerator'], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }).stdout;
    return out.split('\n').filter((l) => l.includes(`"IOUserClientCreator" = "pid ${pid},`)).length;
  }
  if (process.platform === 'linux') {
    const fds = join('/proc', String(pid), 'fd');
    if (!existsSync(fds)) return inconclusive(`the replica's process ${pid} has no fd folder to read its GPU clients from`);
    return readdirSync(fds).map((fd) => { try { return readlinkSync(join(fds, fd)); } catch { return ''; } }).filter((t) => /^\/dev\/(dri\/|nvidia|kgsl|mali)/.test(t)).length;
  }
  return inconclusive(`no reading of a process's GPU clients on ${process.platform}`);
}
