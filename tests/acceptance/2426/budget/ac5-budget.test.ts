import { spawnSync } from 'node:child_process';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { budgetsText } from '../../../../scripts/budget-tasks.mjs';

const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
const AC5 = 'AC5 #2426.102842b2';
const ID = '#2426.102842b2';
const TASKS = { 'sprite-frames-sheet': "sprite.frames on one sheet, under #195's 50 ms a sheet", 'sprite-frames-readings': 'the ground row and body readings, under 2 ms a sheet over the merge base' } as const;
const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);
const show = (v: unknown): string => (JSON.stringify(v) ?? 'undefined').slice(0, 1500);

interface Task { id: string; command: string[]; criteria?: string[] }

describe(`${AC5} budgets`, () => {
  it(`${AC5} budget tasks sprite-frames-sheet (sprite.frames on one sheet, under #195's 50 ms) and sprite-frames-readings (the ground row and body readings, under 2 ms a sheet over the merge base) name the criterion; one reading of each here with the load, and the verdict is the reference Mac's in the local preflight`, () => {
    const tasks = (JSON.parse(budgetsText(join(REPO, 'benchmarks/budgets.json'))) as { tasks?: Task[] }).tasks ?? [];
    const named = tasks.filter((t) => (t.criteria ?? []).includes(ID));
    expect(Object.keys(TASKS).map((id) => named.filter((t) => t.id === id).length), `one budget task naming ${ID} for each of ${Object.keys(TASKS).join(', ')}: ${show(named)}`).toEqual([1, 1]);
    const load = loadavg()[0]!.toFixed(2);
    const readings = Object.entries(TASKS).map(([id, what]) => {
      const t = named.find((x) => x.id === id)!;
      const r = spawnSync(t.command[0]!, t.command.slice(1), { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 26, timeout: 1_200_000, killSignal: 'SIGKILL' });
      expect(r.status, `${id} (${t.command.join(' ')}) exits 0: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
      return `${id}: ${(r.stdout ?? '').trim().split('\n').pop()} (${what})`;
    });
    console.log(`${AC5}: one reading here at load ${load}: ${readings.join('; ')}`);
    inconclusive(`the budgets are measured only on the reference Mac in the local preflight against the merge base; this reading at load ${load} (${readings.join('; ')}) is not that measurement`);
  }, 3_600_000);
});
