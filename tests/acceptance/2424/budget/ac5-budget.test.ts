import { spawnSync } from 'node:child_process';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { budgetsText } from '../../../../scripts/budget-tasks.mjs';

const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
const AC5 = 'AC5 #2424.832b189a';
const ID = '#2424.832b189a';
const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);
const show = (v: unknown): string => (JSON.stringify(v) ?? 'undefined').slice(0, 1500);

interface Task { id: string; command: string[]; criteria?: string[] }

describe(`${AC5} budget`, () => {
  it(`${AC5} a budget task names the criterion and times what chance adds to the snap of a 1,024 px result, held under 1 ms over the merge base; one reading here with the load, and the verdict is the reference Mac's in the local preflight`, () => {
    const tasks = (JSON.parse(budgetsText(join(REPO, 'benchmarks/budgets.json'))) as { tasks?: Task[] }).tasks ?? [];
    const named = tasks.filter((t) => (t.criteria ?? []).includes(ID));
    expect(named.length, `a budget task in benchmarks/tasks/ names ${ID} in its criteria: ${show(tasks.map((t) => t.id))}`).toBeGreaterThan(0);
    const load = loadavg()[0]!.toFixed(2);
    const readings = named.map((t) => {
      const r = spawnSync(t.command[0]!, t.command.slice(1), { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 26, timeout: 1_200_000, killSignal: 'SIGKILL' }); // deadline: a hung budget command fails the test instead of holding the lane
      expect(r.status, `${t.id} (${t.command.join(' ')}) exits 0: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
      return `${t.id}: ${(r.stdout ?? '').trim().split('\n').pop()}`;
    });
    console.log(`${AC5}: one reading here at load ${load}: ${readings.join('; ')}`);
    inconclusive(`the budget is measured only on the reference Mac in the local preflight against the merge base; this reading at load ${load} (${readings.join('; ')}) is not that measurement`);
  }, 3_600_000); // deadline: a hung budget command fails the test instead of holding the lane
});
