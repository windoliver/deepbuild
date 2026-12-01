import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { session, type Session } from '../63/corpus.ts';
import { cleanup, NODE, REPO } from '../63/helpers.ts';
import { openWorld } from '../63/world.ts';
import { sliceOf } from './checks.ts';
import { answerWithOption, deepRead, judgedRun, raiseChoice } from './world.ts';

afterAll(cleanup);

interface Task { id: string; command: string[]; initialReason?: string }
interface Load { start: number; end: number }
interface Judged { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason?: string }
interface Benchmark {
  validateBudgets(current: unknown, base: unknown): void;
  fingerprint(): Record<string, unknown>;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[] }): Judged;
}
const benchmark = (): Promise<Benchmark> => import(join(REPO, 'scripts/benchmark.mjs')) as Promise<Benchmark>;

const SESSIONS = 200;
const LIMIT_MS = 5;
const RUNS = 5;
const PAIRS = 11;
const median = (values: readonly number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

async function recordOf(sessions: readonly Session[], referring: boolean): Promise<{ root: string; refers: Map<string, string[]> }> {
  const w = await openWorld();
  try {
    await w.seed(sessions);
    const refers = new Map<string, string[]>();
    for (const [n, s] of referring ? sessions.entries() : []) {
      const asks = [await raiseChoice(w, s, `Session ${n}: keep its cache on SQLite or in plain files?`), await raiseChoice(w, s, `Session ${n}: keep its queue on SQLite or in plain files?`)];
      for (const ask of asks) await answerWithOption(w, ask, 'files');
      const runs = [await judgedRun(w, s, 'unit'), await judgedRun(w, s, 'lint')];
      refers.set(s.handle, [...asks, ...runs.map((judged) => judged.run)]);
    }
    await w.record.sync();
    return { root: w.root, refers };
  } finally {
    await w.close();
  }
}

it("#1030.87ceafaa the perf lane holds a task whose first measurement names #1030, valid against the merge base's budgets, and the task runs", async () => {
  const { validateBudgets } = await benchmark();
  const current = JSON.parse(readFileSync(join(REPO, 'benchmarks/budgets.json'), 'utf8')) as { tasks: Task[] };
  const base = execFileSync('/usr/bin/git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' }).trim();
  validateBudgets(current, JSON.parse(execFileSync('/usr/bin/git', ['show', `${base}:benchmarks/budgets.json`], { cwd: REPO, encoding: 'utf8' })));
  const tasks = current.tasks.filter((task) => /#1030\b/.test(String(task.initialReason)));
  expect(tasks.length, 'benchmarks/budgets.json holds a task whose first measurement names #1030').toBeGreaterThan(0);
  for (const task of tasks) {
    const [command, ...args] = task.command;
    const ran = spawnSync(command === 'node' ? NODE : command!, args, { cwd: REPO, encoding: 'utf8', timeout: 900_000 });
    expect(ran.status, `${task.id} (${task.command.join(' ')}): ${ran.stderr}`).toBe(0);
  }
}, 1_800_000);

it('#1030.87ceafaa links add under 5 ms to a read on a record of 200 sessions', async (ctx) => {
  const sessions = Array.from({ length: SESSIONS }, (_, n) => session(5000 + n, { count: 6, size: 300 }));
  const timed = sessions[SESSIONS / 2]!.handle;
  const referring = await recordOf(sessions, true);
  const first = sliceOf(deepRead(referring.root), timed);
  const links = (first.slice?.links ?? []).map((link) => link.handle);
  expect(first.problems, `deep read ${timed} --slice --json on the record of ${SESSIONS} sessions`).toEqual([]);
  expect(referring.refers.get(timed)!.filter((handle) => !links.includes(handle)), `the read being timed carries the links of ${timed}: its two asks and the two runs that judged its claims`).toEqual([]);

  const bare = await recordOf(sessions, false);
  const once = (root: string): number => {
    const ran = deepRead(root)(timed);
    expect(ran.status, `deep read ${timed} --slice --json: ${ran.stderr}`).toBe(0);
    return ran.ms;
  };
  for (let warm = 0; warm < 3; warm++) { once(referring.root); once(bare.root); }
  const adds: number[] = [];
  const loads: Load[] = [];
  for (let run = 0; run < RUNS; run++) {
    const start = loadavg()[0]!;
    const withLinks: number[] = [];
    const without: number[] = [];
    for (let pair = 0; pair < PAIRS; pair++) {
      if (pair % 2) { without.push(once(bare.root)); withLinks.push(once(referring.root)); } else { withLinks.push(once(referring.root)); without.push(once(bare.root)); }
    }
    loads.push({ start, end: loadavg()[0]! });
    adds.push(Math.max(0, median(withLinks) - median(without)));
  }
  const { fingerprint, judgeLimit } = await benchmark();
  const machine = fingerprint();
  const judged = judgeLimit({ limit: LIMIT_MS, runs: adds, fingerprint: machine, loads });
  const shown = `${judged.status}: links add to deep read ${timed} --slice on a record of ${SESSIONS} sessions (ms) ${adds.map((ms) => ms.toFixed(2)).join(', ')} against ${LIMIT_MS}, one-minute load at each run's start and end ${loads.map((load) => `${load.start.toFixed(1)}/${load.end.toFixed(1)}`).join(', ')}, on ${String(machine.model)}${judged.reason ? ` (${judged.reason})` : ''}`;
  console.log(shown);
  expect(judged.status, shown).not.toBe('FAIL');
  if (judged.status !== 'PASS') ctx.skip(shown);
}, 3_600_000);
