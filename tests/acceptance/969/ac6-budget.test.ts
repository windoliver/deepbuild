import { spawnSync } from 'node:child_process';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { budgetsText } from '../../../scripts/budget-tasks.mjs';
import { AC, REPO, TIMEOUT, inconclusive } from './helpers.ts';

interface Task { id: string; command: string[]; criteria?: string[]; limits?: { p50Ms?: number } }
const COMMAND = ['node', 'tests/acceptance/969/budget-run.mjs'];

it(`${AC[6]} a budget task runs the 1,025 × 1,025 erode with 100 fluvial steps, 50 thermal steps and 200,000 droplets under 30 s for the budget window; one reading here, and the verdict is the window's`, () => {
  const tasks = (JSON.parse(budgetsText(join(REPO, 'benchmarks/budgets.json'))) as { tasks: Task[] }).tasks;
  const mine = tasks.filter((t) => (t.criteria ?? []).includes(AC[6]));
  expect(mine.map((t) => t.command), `one task of benchmarks/budgets.json names ${AC[6]} and runs ${COMMAND.join(' ')}`).toEqual([COMMAND]);
  expect(mine[0]!.limits?.p50Ms, 'its limit is 30 s or less').toBeLessThanOrEqual(30_000);
  const load = loadavg()[0]!.toFixed(2);
  const t0 = performance.now();
  const r = spawnSync(process.execPath, [COMMAND[1]!], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 26, timeout: 1_200_000, killSignal: 'SIGKILL' });
  const ms = performance.now() - t0;
  expect(r.status, `${COMMAND.join(' ')} exits 0: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  console.log(`${AC[6]}: one reading here, ${(ms / 1000).toFixed(2)} s at load ${load}`);
  inconclusive(`the budget is measured only in the scheduled budget window at the merged commit against its merge base; this reading, ${(ms / 1000).toFixed(2)} s at load ${load}, is not that measurement`);
}, TIMEOUT);
