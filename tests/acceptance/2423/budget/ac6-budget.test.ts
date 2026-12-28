import { spawnSync } from 'node:child_process';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { budgetsText } from '../../../../scripts/budget-tasks.mjs';

const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
const ID = '#2423.df230c78';
const AC6 = `AC6 ${ID}`;
const TIMEOUT = 3_600_000;
const REDUCE = { id: 'pixel-reduce-1024', target: 'reduce_ms', limit: 100 } as const;
const GRID = { id: 'pixel-snap-1024', target: 'snap_ms', limit: 100, command: ['node', 'benchmarks/pixel-snap.mjs'] } as const;
const PLANT = 'reduce_slow';
const show = (v: unknown): string => (JSON.stringify(v) ?? 'undefined').slice(0, 1500);
const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);

interface Task { id: string; command: string[]; targets?: Record<string, number>; criteria?: string[] }
interface Reading { runs: number[]; idle: (number | null)[]; loads: { start: number; end: number }[] }
interface Judged { status: string; reason?: string }
interface Benchmark { judgeLimit(input: { limit: number; runs: number[]; idle: (number | null)[]; loads: unknown[]; fingerprint: unknown }): Judged }

function namedTask(id: string): Task {
  const tasks = (JSON.parse(budgetsText(join(REPO, 'benchmarks/budgets.json'))) as { tasks?: Task[] }).tasks ?? [];
  const named = tasks.filter((t) => t.id === id && (t.criteria ?? []).includes(ID));
  expect(named.length, `one budget task ${id} naming ${ID}: ${show(tasks.filter((t) => (t.criteria ?? []).includes(ID)))}`).toBe(1);
  return named[0]!;
}

async function readOnce(task: Task, target: string, limit: number, plant?: string): Promise<{ reading: Reading; verdict: Judged; told: string }> {
  const load = loadavg()[0]!.toFixed(2);
  const r = spawnSync(task.command[0]!, task.command.slice(1), {
    cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 26, timeout: 1_200_000, killSignal: 'SIGKILL', env: { ...process.env, DEEP_HUB_PLANT: plant ?? '' },
  });
  expect(r.status, `${task.id} (${task.command.join(' ')}) exits 0: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const last = JSON.parse((r.stdout ?? '').trim().split('\n').pop() ?? '{}') as { fingerprint?: unknown; targets?: Record<string, Reading> };
  const reading = last.targets?.[target];
  expect(Array.isArray(reading?.runs) && reading!.runs.length === 5, `${task.id} prints targets.${target} {runs, idle, loads} of five runs on its last line: ${show(last)}`).toBe(true);
  const { judgeLimit } = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
  const verdict = judgeLimit({ limit, runs: reading!.runs, idle: reading!.idle, loads: reading!.loads, fingerprint: last.fingerprint });
  const told = `${plant ? `planted ${plant}: ` : ''}${task.id} ${target} runs ${reading!.runs.join(', ')} ms against ${limit} ms at load ${load}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
  console.log(`${AC6} ${told}`);
  return { reading: reading!, verdict, told };
}

describe(`${AC6} budgets: the reduce of a 1,024 px result under 100 ms, and a job asked as grid gains no work`, () => {
  it(`${AC6} budget task ${REDUCE.id} names the criterion and holds ${REDUCE.target} to ${REDUCE.limit} ms; one reading here judged by judgeLimit, FAIL failing and anything off the reference Mac INCONCLUSIVE`, async () => {
    const task = namedTask(REDUCE.id);
    expect(task.targets?.[REDUCE.target], `${REDUCE.id} targets ${REDUCE.target} ${REDUCE.limit}: ${show(task)}`).toBe(REDUCE.limit);
    const { verdict, told } = await readOnce(task, REDUCE.target, REDUCE.limit);
    expect(verdict.status, told).not.toBe('FAIL');
    if (verdict.status !== 'PASS') inconclusive(told);
  }, TIMEOUT);

  it(`${AC6} budget task ${GRID.id}, the drawing job's grid snap as the merge base times it, names the criterion too; one reading here, and its comparison with the merge base is the local preflight's`, async () => {
    const task = namedTask(GRID.id);
    expect([task.command, task.targets?.[GRID.target]], `${GRID.id} keeps the merge base's command and target: ${show(task)}`).toEqual([GRID.command, GRID.limit]);
    const { verdict, told } = await readOnce(task, GRID.target, GRID.limit);
    expect(verdict.status, told).not.toBe('FAIL');
    inconclusive(`a job asked as grid gaining no work is judged against the merge base's ${GRID.id} by the local preflight on the reference Mac, not by this reading: ${told}`);
  }, TIMEOUT);

  it(`${AC6} planted ${PLANT}, a reduce that waits 150 ms before it answers, reads every one of the five runs of ${REDUCE.id} over ${REDUCE.limit} ms`, async () => {
    const { reading, verdict, told } = await readOnce(namedTask(REDUCE.id), REDUCE.target, REDUCE.limit, PLANT);
    expect(reading.runs.every((ms) => ms > REDUCE.limit), told).toBe(true);
    expect(verdict.status, told).not.toBe('PASS');
  }, TIMEOUT);
});
