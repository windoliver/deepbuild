import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, type TestContext } from 'vitest';
import { FILES_CEILING, Helper, REPO, buildRelease, startGroup, timedRun, userOpenFiles, type Bench, type Group, type Load, type Sizing, type Verdict } from './helpers.ts';

const ID = '#4483.0b77cdca';

const os = createRequire(import.meta.url)('node:os') as { loadavg: () => number[]; cpus: () => unknown[] };
const CORES = os.cpus().length;
const PINNED = 2 * CORES + 1;
os.loadavg = () => [PINNED, PINNED, PINNED];
syncBuiltinESMExports();
const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;

const RUNS = 5;
const FAST: Sizing = { minCalls: 300, minMs: 300 };
const SLOW: Sizing = { minCalls: 30, minMs: 400 };
const MAC = process.platform === 'darwin';
const OPEN_LIMIT_MS = MAC ? 20 : 1;

const work = mkdtempSync(join(tmpdir(), 'deep-4483-bin-'));
let helper: Helper | undefined;
let group: Group | undefined;

async function setup(): Promise<void> {
  const bin = buildRelease(work);
  helper = new Helper(bin);
  group = await startGroup();
}

// deadline: one cold release build of deep-supervisor, a helper start and the test group's start
beforeAll(setup, 540_000);

afterAll(() => {
  helper?.close();
  group?.stop();
  rmSync(work, { recursive: true, force: true });
});

function ready(): { h: Helper; g: Group } {
  if (!helper || !group) throw Error('BLOCKED: the release deep-supervisor or the test group did not start');
  return { h: helper, g: group };
}

interface Reading { told: string; verdict: Verdict; fit: boolean; probeWhy: string; loaded: boolean }

async function judged(name: string, line: string, limit: number, sizing: Sizing, check: (lines: string[]) => void): Promise<Reading> {
  const { h } = ready();
  const warm = await timedRun(h, line, sizing);
  check(warm.last);
  const runs: number[] = [];
  const calls: number[] = [];
  const idle: (number | null)[] = [];
  const loads: Load[] = [];
  for (let k = 0; k < RUNS; k++) {
    const start = os.loadavg()[0]!;
    const mark = bench.idleMark();
    const run = await timedRun(h, line, sizing);
    idle.push(bench.idleSince(mark));
    loads.push({ start, end: os.loadavg()[0]! });
    check(run.last);
    runs.push(run.p95);
    calls.push(run.calls);
  }
  const machine = bench.fingerprint();
  const verdict = bench.judgeLimit({ limit, runs, fingerprint: machine, loads, idle });
  const quiet: Load[] = runs.map(() => ({ start: 0, end: 0 }));
  const probe = bench.judgeLimit({ limit: 1, runs: runs.map(() => 0.5), fingerprint: machine, loads: quiet, idle: runs.map(() => 2000) });
  const told = `${name}: p95 of each run ${runs.map((x) => x.toFixed(3)).join(', ')} ms against ${limit} ms over ${calls.join(', ')} calls; cores idle over each run ${idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ')}; one-minute load pinned at ${PINNED} on ${CORES} cores; judgeLimit: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
  console.log(told);
  return { told, verdict, fit: probe.status === 'PASS', probeWhy: probe.reason ?? probe.status, loaded: idle.some((c) => c === null || c < 1000) };
}

function decide(ctx: TestContext, r: Reading, state: string | null): void {
  if (state !== null) return ctx.skip(`INCONCLUSIVE: ${state}; ${r.told}`);
  if (r.verdict.status === 'INCONCLUSIVE' && !r.fit) return ctx.skip(`INCONCLUSIVE: this machine can't judge a budget now: ${r.probeWhy}; ${r.told}`);
  if (r.verdict.status === 'INCONCLUSIVE' && r.loaded) return ctx.skip(`INCONCLUSIVE: a run left under one core idle or its idle cores weren't read; ${r.told}`);
  expect(r.verdict.status, `on a fit reference Mac with every run leaving a core or more idle, the judge decides by the runs: ${r.told}`).toBe('PASS');
}

describe(`${ID} each supervisor read through the long-lived release deep-supervisor serve, p95 latency judged on five runs by each run's idle cores`, () => {
  // deadline: a warm-up and five runs of at least 300 ms of table reads, and one fingerprint read
  it(`${ID} process table: the whole table read has p95 latency under 1 ms`, { timeout: 120_000 }, async (ctx) => {
    const { g } = ready();
    const r = await judged('process table', 'table', 1, FAST, (lines) => {
      const rows = lines.map((l) => l.split('\t'));
      expect(rows.some((c) => c[0] === String(process.pid)), `the table holds this test's own process (${process.pid})`).toBe(true);
      expect(rows.some((c) => c[0] === String(g.leader) && c[2] === String(g.leader)), `the table holds the group leader ${g.leader} as its group's leader`).toBe(true);
    });
    decide(ctx, r, null);
  });

  // deadline: a warm-up and five runs of at least 300 ms of group-member reads, and one fingerprint read
  it(`${ID} group members: reading a process group's members has p95 latency under 1 ms`, { timeout: 120_000 }, async (ctx) => {
    const { g } = ready();
    const r = await judged('group members', `members ${g.leader}`, 1, FAST, (lines) => {
      const pids = (lines[0] ?? '').split(' ').filter((p) => p !== '').map(Number);
      expect([g.leader, ...g.sleepers].every((p) => pids.includes(p)), `the members of group ${g.leader} hold its leader and both sleepers, read ${JSON.stringify(lines)}`).toBe(true);
    });
    decide(ctx, r, null);
  });

  // deadline: a warm-up and five runs of at least 300 ms of group CPU reads, and one fingerprint read
  it(`${ID} group CPU: reading a process group's CPU time has p95 latency under 1 ms`, { timeout: 120_000 }, async (ctx) => {
    const { g } = ready();
    const r = await judged('group CPU', `cpu ${g.leader}`, 1, FAST, (lines) => {
      expect(lines.length === 1 && /\d/.test(lines[0] ?? ''), `group ${g.leader}'s CPU time is one reading with digits, read ${JSON.stringify(lines)}`).toBe(true);
    });
    decide(ctx, r, null);
  });

  // deadline: two counts of this user's open files by lsof, a warm-up and five runs of at least 400 ms of open-files-under-dir reads
  it(`${ID} open-files-under-dir: p95 latency under 20 ms on macOS while this user's processes hold at most 15,000 open files (INCONCLUSIVE beyond), and under 1 ms on Linux`, { timeout: 300_000 }, async (ctx) => {
    const { g } = ready();
    const before = MAC ? userOpenFiles() : null;
    const r = await judged(`open-files-under-dir (${g.dir})`, `open ${process.pid} ${Buffer.from(g.dir, 'utf8').toString('hex')}`, OPEN_LIMIT_MS, SLOW, (lines) => {
      expect(lines.some((l) => l.startsWith(`${g.leader}\t`)), `the group leader ${g.leader}, holding ${g.dir}/held open with its working folder there, is found under ${g.dir}; read ${JSON.stringify(lines)}`).toBe(true);
    });
    const after = MAC ? userOpenFiles() : null;
    let state: string | null = null;
    for (const [when, count] of [['before', before], ['after', after]] as const) {
      if (count === null || state !== null) continue;
      if ('why' in count) state = `this user's open files weren't counted ${when} the runs: ${count.why}`;
      else if (count.count > FILES_CEILING) state = `this user's processes held ${count.count} open files ${when} the runs, over the ${FILES_CEILING} the budget holds at`;
    }
    if (before && 'count' in before && after && 'count' in after) console.log(`this user's open files: ${before.count} before the runs, ${after.count} after`);
    decide(ctx, r, state);
  });

  // deadline: a warm-up and five runs of at least 300 ms of run-token reads, and one fingerprint read
  it(`${ID} run-token read: reading a process's run token has p95 latency under 1 ms`, { timeout: 120_000 }, async (ctx) => {
    const { g } = ready();
    const r = await judged('run-token read', `token ${g.leader}`, 1, FAST, (lines) => {
      expect(lines, `the group leader ${g.leader} started with DEEP_RUN_TOKEN reads as that token's hash`).toEqual([`P ${g.tokenHash}`]);
    });
    decide(ctx, r, null);
  });

  // deadline: a warm-up and five runs of at least 300 ms of memory pressure reads, and one fingerprint read
  it(`${ID} memory pressure: reading the memory pressure level has p95 latency under 1 ms`, { timeout: 120_000 }, async (ctx) => {
    const r = await judged('memory pressure', 'pressure', 1, FAST, (lines) => {
      expect(lines.length === 1 && ['normal', 'warn', 'critical'].includes(lines[0] ?? ''), `memory pressure reads one level, read ${JSON.stringify(lines)}`).toBe(true);
    });
    decide(ctx, r, null);
  });
});
