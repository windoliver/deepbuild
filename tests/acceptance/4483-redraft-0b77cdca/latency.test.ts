import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { groupCpu, groupMembers, openUnder } from '../../../packages/supervisor/src/index.ts';
import { table, tokenOf } from '../../../packages/supervisor/src/procs.ts';
import { C1, REPO, freshFolder, memoryPressureThroughTheQueue, startSleeper, stopSleepers } from './reads.ts';

afterAll(stopSleepers);

interface Load { start: number; end: number }
interface OpenFiles { start: number | null; end: number | null }
interface Judged { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason?: string }
interface Benchmark {
  fingerprint(): Record<string, unknown>;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[] }): Judged;
}
const benchmark = (): Promise<Benchmark> => import(join(REPO, 'scripts/benchmark.mjs')) as Promise<Benchmark>;

const LIMIT_MS = 1;
const OPEN_UNDER_MACOS_LIMIT_MS = 20;
const MOST_OPEN_FILES = 15_000;
const RUNS = 5;
const WARM = 3;
const SAMPLES = 40;
const RUN_CAP_MS = 2_000;
const SPACED_SAMPLES = 10;
const PAST_THE_HUBS_ONE_SECOND_KEEP_MS = 1_050;

const VNODE_DESCRIPTORS_OF_THIS_USERS_PROCESSES = [
  'import ctypes, errno, os, sys',
  "libproc = ctypes.CDLL('/usr/lib/libproc.dylib', use_errno=True)",
  'PROC_UID_ONLY, PROC_PIDLISTFDS, PROX_FDTYPE_VNODE, FDINFO_BYTES = 4, 1, 1, 8',
  'uid = os.getuid()',
  'room = libproc.proc_listpids(PROC_UID_ONLY, uid, None, 0) + 4096',
  'pids = (ctypes.c_int * (room // 4))()',
  'listed = libproc.proc_listpids(PROC_UID_ONLY, uid, pids, ctypes.sizeof(pids))',
  'if listed <= 0 or listed >= ctypes.sizeof(pids): sys.exit(1)',
  'files = 0',
  'for pid in pids[: listed // 4]:',
  '    if pid <= 0: continue',
  '    room = max(libproc.proc_pidinfo(pid, PROC_PIDLISTFDS, 0, None, 0), 0) + 256 * FDINFO_BYTES',
  '    fds = (ctypes.c_uint32 * (room // 4))()',
  '    ctypes.set_errno(0)',
  '    got = libproc.proc_pidinfo(pid, PROC_PIDLISTFDS, 0, fds, ctypes.sizeof(fds))',
  '    if got <= 0 and ctypes.get_errno() == errno.ESRCH: continue',
  '    if got < 0 or (got == 0 and ctypes.get_errno() != 0) or got >= ctypes.sizeof(fds): sys.exit(1)',
  '    files += sum(1 for at in range(got // FDINFO_BYTES) if fds[2 * at + 1] == PROX_FDTYPE_VNODE)',
  'print(files)',
].join('\n');

function thisUsersOpenFiles(): number | null {
  const count = spawnSync('/usr/bin/python3', ['-I', '-c', VNODE_DESCRIPTORS_OF_THIS_USERS_PROCESSES], { encoding: 'utf8', timeout: 30_000 });
  const printed = count.status === 0 ? count.stdout.trim() : '';
  return /^\d+$/.test(printed) ? Number(printed) : null;
}

const p95 = (values: readonly number[]): number => [...values].sort((a, b) => a - b)[Math.max(0, Math.ceil(values.length * 0.95) - 1)]!;

async function p95Runs(read: () => Promise<unknown>, apartMs: number, countsOpenFiles: boolean): Promise<{ runs: number[]; loads: Load[]; samples: number[]; openFiles: OpenFiles[] }> {
  for (let i = 0; i < WARM; i++) await read();
  const runs: number[] = [];
  const loads: Load[] = [];
  const samples: number[] = [];
  const openFiles: OpenFiles[] = [];
  for (let run = 0; run < RUNS; run++) {
    const start = loadavg()[0]!;
    const filesAtStart = countsOpenFiles ? thisUsersOpenFiles() : null;
    const began = performance.now();
    const times: number[] = [];
    while (times.length < (apartMs ? SPACED_SAMPLES : SAMPLES) && (apartMs || times.length === 0 || performance.now() - began < RUN_CAP_MS)) {
      if (apartMs) await new Promise((done) => setTimeout(done, apartMs));
      const t = performance.now();
      await read();
      times.push(performance.now() - t);
    }
    openFiles.push({ start: filesAtStart, end: countsOpenFiles ? thisUsersOpenFiles() : null });
    loads.push({ start, end: loadavg()[0]! });
    runs.push(p95(times));
    samples.push(times.length);
  }
  return { runs, loads, samples, openFiles };
}

const counted = (count: number | null): string => (count === null ? 'unread' : String(count));

async function judged(what: string, read: () => Promise<unknown>, ctx: { skip: (note: string) => void }, options: { limit?: number; apartMs?: number; openFileCondition?: boolean } = {}): Promise<void> {
  const { limit = LIMIT_MS, apartMs = 0, openFileCondition = false } = options;
  const { runs, loads, samples, openFiles } = await p95Runs(read, apartMs, openFileCondition);
  const { fingerprint, judgeLimit } = await benchmark();
  const machine = fingerprint();
  const result = judgeLimit({ limit, runs, fingerprint: machine, loads });
  const outOfFitState = openFileCondition && openFiles.some(({ start, end }) => [start, end].some((count) => count === null || count > MOST_OPEN_FILES));
  const status = outOfFitState && result.status !== 'BLOCKED' ? 'INCONCLUSIVE' : result.status;
  const reason = outOfFitState
    ? `a reading, not a budget result: this user's processes held more than ${MOST_OPEN_FILES} open files, or the count can't be read, at a run's start or end; judged alone, the runs read ${result.status}${result.reason ? `: ${result.reason}` : ''}`
    : result.reason;
  const files = openFileCondition ? `, this user's processes' open files at each run's start and end ${openFiles.map(({ start, end }) => `${counted(start)}/${counted(end)}`).join(', ')} against at most ${MOST_OPEN_FILES}` : '';
  const shown = `${status}: ${what} p95 (ms) of five runs ${runs.map((ms) => ms.toFixed(3)).join(', ')} over ${samples.join('/')} calls against ${limit}${files}, one-minute load at each run's start and end ${loads.map((l) => `${l.start.toFixed(1)}/${l.end.toFixed(1)}`).join(', ')}, on ${String(machine.model)} ${String(machine.chip)}, power ${String(machine.power)}, Low Power Mode ${String(machine.lowPowerMode)}, thermal ${String(machine.thermalState)}, macOS ${String(machine.macosBuild)}${reason ? ` (${reason})` : ''}`;
  console.log(`${C1} ${shown}`);
  expect(status, shown).not.toBe('FAIL');
  expect(status, shown).not.toBe('BLOCKED');
  if (status !== 'PASS') ctx.skip(shown);
}

describe(`${C1} each of the six reads answers within 1 ms at p95 on the reference Mac, open-files-under-dir on macOS within 20 ms while this user's processes hold at most 15,000 open files`, () => {
  it(`${C1} the process table of every process answers within 1 ms at p95`, async (ctx) => {
    await judged('table()', () => table(), ctx);
  }, 600_000);

  it(`${C1} group members answer within 1 ms at p95`, async (ctx) => {
    const pid = await startSleeper();
    await judged('groupMembers(pgid)', () => groupMembers(pid), ctx);
  }, 600_000);

  it(`${C1} group CPU answers within 1 ms at p95`, async (ctx) => {
    const pid = await startSleeper();
    await judged('groupCpu(pgid)', () => groupCpu(pid), ctx);
  }, 600_000);

  it(`${C1} open-files-under-dir answers within 20 ms at p95 on macOS while this user's processes hold at most 15,000 open files, and within 1 ms on Linux`, async (ctx) => {
    const dir = freshFolder();
    await startSleeper({ cwd: dir });
    ctx.onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
    await judged('openUnder(dir)', () => openUnder(dir), ctx, process.platform === 'darwin' ? { limit: OPEN_UNDER_MACOS_LIMIT_MS, openFileCondition: true } : {});
  }, 600_000);

  it(`${C1} the run-token read answers within 1 ms at p95`, async (ctx) => {
    const pid = await startSleeper({ token: 'acceptance-4483-run-token' });
    await judged('tokenOf(pid)', () => tokenOf(pid), ctx);
  }, 600_000);

  it(`${C1} memory pressure, as a deep lease's wait reads it afresh each time, answers within 1 ms at p95`, async (ctx) => {
    await judged('HeavyQueue.wait (memory pressure)', () => memoryPressureThroughTheQueue(), ctx, { apartMs: PAST_THE_HUBS_ONE_SECOND_KEEP_MS });
  }, 600_000);
});
