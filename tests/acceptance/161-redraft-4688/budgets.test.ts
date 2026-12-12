import { join } from 'node:path';
import { beforeAll, describe, expect, it, type TestContext } from 'vitest';
import { budgetsText } from '../../../scripts/budget-tasks.mjs';
import { benchmark, decide, driver, type Load, type Machine, operators, pinned, REPO, showRuns, TIMEOUT, unfit } from './helpers.ts';

const ID = '#161.729a03cd';

interface Check { id: string; outcome: string | null; code: string | null; compile_ms: number | null; thread: string | null; ui_thread: string | null }
interface Run {
  warm: boolean; checks?: Check[];
  pack_check_ms?: number; operator_compile_ms?: number; still_dispatches?: number;
  loadStart?: number; loadEnd?: number; idle?: number | null;
}
interface Report { ok: boolean; error?: string; cores: number; operators: string[]; records: Run[] }
interface Task { id: string; command: string[]; targets?: Record<string, number>; criteria?: string[] }

let report: Report;
let machine: Machine;

function timed(): { runs: Run[]; loads: Load[]; idle: (number | null)[] } {
  const runs = report.records.filter((r) => !r.warm);
  if (!report.ok || runs.length !== 5) throw Error(`BLOCKED ${ID}: the perf task's fx-pack mode gave ${runs.length} of five runs after a warm-up: ${report.error ?? ''}`);
  const loads = runs.map((r) => ({ start: r.loadStart ?? Number.NaN, end: r.loadEnd ?? Number.NaN }));
  pinned(ID, report.cores, loads);
  return { runs, loads, idle: runs.map((r) => r.idle ?? null) };
}

describe(`${ID} Budgets, on the reference Mac in the local preflight, compared with the merge base: the pack checks in under 2 s, each operator compiles in under 20 ms off the UI thread, and a still canvas dispatches none`, () => {
  beforeAll(async () => {
    report = driver<Report>(ID, 'fx-budgets.mjs', []);
    machine = (await benchmark()).fingerprint();
    console.log(`${ID} machine: ${JSON.stringify(machine)}; ${report.cores} cores`);
  },
  // deadline: the release builds and six runs of the perf task take well under an hour on a reference Mac; four hours only turns a hang into BLOCKED
  TIMEOUT);

  it(`${ID} fx@1 installs with its pack check under 2 s, and a still canvas whose group names three of its operators dispatches none of them from frame 4 on (perf task canvas-fx-pack, five runs after a warm-up)`, async (ctx: TestContext) => {
    const tasks = (JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))) as { tasks: Task[] }).tasks;
    const task = tasks.find((t) => (t.criteria ?? []).includes(ID));
    expect(task?.command, `FAIL ${ID} the perf lane holds no task under ${ID} that runs node benchmarks/canvas.mjs fx-pack, so nothing compares these budgets with the merge base`).toEqual(['node', 'benchmarks/canvas.mjs', 'fx-pack']);
    expect(task?.targets, `FAIL ${ID} the perf task ${task?.id} must hold the issue's targets: ${JSON.stringify(task?.targets)}`).toMatchObject({ pack_check_ms: 2000, operator_compile_ms: 20, still_dispatches: 0 });
    const { runs, loads, idle } = timed();
    showRuns(ID, 'pack check', runs.map((r) => r.pack_check_ms ?? Number.NaN), 'ms', loads, idle);
    showRuns(ID, 'still canvas', runs.map((r) => r.still_dispatches ?? Number.NaN), 'passes naming fx.levels@1, fx.radial_blur@1 or fx.turbulent_displace@1 from frame 4 on', loads, idle);
    expect(runs.map((r) => r.still_dispatches), `FAIL ${ID} a still canvas dispatched its group's fx@1 passes again after its first frames`).toEqual([0, 0, 0, 0, 0]);
    const { judgeLimit } = await benchmark();
    const verdict = judgeLimit({ limit: 2000, runs: runs.map((r) => r.pack_check_ms ?? Number.NaN), fingerprint: machine, loads, idle });
    decide(ctx, ID, 'the pack check of fx@1 on install', [{ name: 'pack_check_ms', verdict }], idle, await unfit(machine));
  },
  // deadline: the work is done in beforeAll; this bounds only the judging
  60_000);

  it(`${ID} each of fx@1's operators is accepted and compiles in under 20 ms off the UI thread (perf task canvas-fx-pack, the slowest of them in each of five runs after a warm-up)`, async (ctx: TestContext) => {
    const ids = operators().map((o) => o.id);
    const checked = report.records.filter((r) => r.checks);
    if (!checked.length) throw Error(`BLOCKED ${ID}: no deep-gpu run of the operators' checks answered: ${report.error ?? ''}`);
    for (const record of checked) {
      expect(record.checks!.map((c) => c.id), `FAIL ${ID} a run must check every one of fx@1's ${ids.length} operators`).toEqual(ids);
      const bad = record.checks!.filter((c) => c.outcome !== 'accepted' || c.thread === null || c.thread === c.ui_thread);
      expect(bad.map((c) => `${c.id}: ${c.outcome ?? c.code} on thread ${c.thread} (the UI thread is ${c.ui_thread})`), `FAIL ${ID} every operator is accepted and compiles off the UI thread${record.warm ? ' (warm-up)' : ''}`).toEqual([]);
    }
    const { runs, loads, idle } = timed();
    runs.forEach((r, k) => {
      const slowest = [...r.checks!].sort((a, b) => (b.compile_ms ?? 0) - (a.compile_ms ?? 0)).slice(0, 3);
      console.log(`${ID} run ${k + 1}: the slowest compiles ${slowest.map((c) => `${c.id} ${c.compile_ms} ms on ${c.thread}`).join(', ')}`);
    });
    showRuns(ID, 'slowest operator compile', runs.map((r) => r.operator_compile_ms ?? Number.NaN), 'ms', loads, idle);
    const { judgeLimit } = await benchmark();
    const verdict = judgeLimit({ limit: 20, runs: runs.map((r) => r.operator_compile_ms ?? Number.NaN), fingerprint: machine, loads, idle });
    decide(ctx, ID, 'the slowest fx@1 operator compile', [{ name: 'operator_compile_ms', verdict }], idle, await unfit(machine));
  },
  // deadline: the work is done in beforeAll; this bounds only the judging
  60_000);
});
