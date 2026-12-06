import { spawnSync } from 'node:child_process';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, it } from 'vitest';
import { REPO, builtHelper, hexOf, serve, startHolder, type Serve } from './helpers.ts';

const RUNS = 5;
const RUN_FLOOR_MS = 200;
const OPEN_FILES_FIT = 15_000;

interface IdleMark { at: number; ticks: unknown }
interface Judged { status: string; reason?: string }
interface Benchmark {
  fingerprint(): unknown;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: { start: number; end: number }[]; idle: (number | null)[] }): Judged;
}

interface Read { name: string; line: string; limit: number; samples: number }

const p95 = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(0.95 * sorted.length) - 1)]!;
};

async function oneRun(helper: Serve, read: Read, wrong: string[]): Promise<number> {
  const took: number[] = [];
  const began = performance.now();
  while (took.length < read.samples || performance.now() - began < RUN_FLOOR_MS) {
    const at = performance.now();
    const answer = await helper.ask(read.line);
    took.push(performance.now() - at);
    if (/^(?:ERR |the helper closed)/.test(answer[0] ?? '')) wrong.push(`${read.name}: ${answer[0]}`);
  }
  return p95(took);
}

function thisUsersOpenFiles(): number | null {
  const listed = spawnSync('/usr/sbin/lsof', ['-n', '-P', '-w', '-u', String(process.getuid!()), '-F', 'f'], { encoding: 'utf8', maxBuffer: 1 << 30 });
  if (listed.error || !listed.stdout) return null;
  return listed.stdout.split('\n').filter((line) => /^f\d+$/.test(line)).length;
}

it('AC1 #4483.0b77cdca: the process table, group members, group CPU, run-token read and memory pressure take under 1 ms at p95, and open files under a folder under 1 ms on Linux and under 20 ms on macOS while this user holds at most 15,000 open files', async (ctx) => {
  if (process.platform !== 'darwin' && process.platform !== 'linux') return ctx.skip(`INCONCLUSIVE: the reads are budgeted on macOS and Linux, not ${process.platform}`);
  const bench = (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Benchmark;
  const helperPath = builtHelper();
  const holder = await startHolder();
  const helper = serve(helperPath, ['serve']);
  const macos = process.platform === 'darwin';
  const openFiles = macos ? thisUsersOpenFiles() : null;
  const reads: Read[] = [
    { name: 'process table', line: 'table', limit: 1, samples: 100 },
    { name: 'group members', line: `members ${holder.pid}`, limit: 1, samples: 100 },
    { name: 'group CPU', line: `cpu ${holder.pid}`, limit: 1, samples: 100 },
    { name: 'open files under a folder', line: `open ${process.pid} ${hexOf(holder.dir)}`, limit: macos ? 20 : 1, samples: 40 },
    { name: 'run-token read', line: `token ${holder.pid}`, limit: 1, samples: 100 },
    { name: 'memory pressure', line: 'pressure', limit: 1, samples: 100 },
  ];
  const wrong: string[] = [];
  const told: string[] = [];
  const statuses: string[] = [];
  try {
    const machine = bench.fingerprint();
    for (const read of reads) {
      await oneRun(helper, read, wrong);
      const runs: number[] = [];
      const idle: (number | null)[] = [];
      const loads: { start: number; end: number }[] = [];
      for (let k = 0; k < RUNS; k++) {
        const start = loadavg()[0]!;
        const mark = bench.idleMark();
        runs.push(await oneRun(helper, read, wrong));
        idle.push(bench.idleSince(mark));
        loads.push({ start, end: loadavg()[0]! });
      }
      const judged = bench.judgeLimit({ limit: read.limit, runs, fingerprint: machine, loads, idle });
      const unfit = macos && read.line.startsWith('open ') && (openFiles === null || openFiles > OPEN_FILES_FIT);
      const status = unfit ? 'INCONCLUSIVE' : judged.status;
      statuses.push(status);
      told.push(`${read.name}: p95 ms of five runs ${runs.map((ms) => ms.toFixed(3)).join(', ')} against ${read.limit} ms, idle cores ${idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ')}, 1-minute loads ${loads.map((l) => `${l.start.toFixed(1)}-${l.end.toFixed(1)}`).join(', ')}: ${status}${unfit ? ` (this user's processes hold ${openFiles ?? 'an unread count of'} open files, over ${OPEN_FILES_FIT}: machine state, like load; the judge read ${judged.status})` : ''}${judged.reason ? ` (${judged.reason})` : ''}`);
    }
  } finally {
    helper.close();
    holder.stop();
  }
  console.log(told.join('\n'));
  expect(wrong, 'answers that are no reading').toEqual([]);
  expect(told.filter((_, k) => statuses[k] === 'FAIL' || statuses[k] === 'BLOCKED'), 'reads over their budget').toEqual([]);
  if (statuses.some((status) => status !== 'PASS')) ctx.skip(`INCONCLUSIVE: ${told.filter((_, k) => statuses[k] !== 'PASS').join('; ')}`);
}, 900_000);
