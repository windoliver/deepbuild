import { spawnSync } from 'node:child_process';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { budgetsText } from '../../../scripts/budget-tasks.mjs';
import { AC, ID, REPO, TIMEOUT, inconclusive } from './helpers.ts';

interface Task { id: string; command: string[]; criteria?: string[]; limits?: { p50Ms?: number } }
const RUN = 'tests/acceptance/919/budget-run.mjs';
const SHEETS = ['node', RUN, 'sheets'];
const PLAIN = ['node', RUN, 'plain'];

function reading(command: string[]): { ms: number; work: unknown } {
  const t0 = performance.now();
  const r = spawnSync(process.execPath, command.slice(1), { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 26, timeout: 1_200_000, killSignal: 'SIGKILL' });
  const ms = performance.now() - t0;
  expect(r.status, `${command.join(' ')} exits 0: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const last = (r.stdout ?? '').trim().split('\n').filter((l) => l.startsWith('{')).pop() ?? '{}';
  return { ms, work: (JSON.parse(last) as { work?: unknown }).work };
}

it(`${AC[6]} budget tasks hold twelve 1 s effects at 30 fps exported to sheets in 96 × 96 cells under 2 s together, and a piece with no sheet export to the merge base's work, for the budget window; one reading here, and the verdict is the window's`, () => {
  const tasks = (JSON.parse(budgetsText(join(REPO, 'benchmarks/budgets.json'))) as { tasks: Task[] }).tasks;
  const mine = tasks.filter((t) => (t.criteria ?? []).includes(ID[6]));
  expect(mine.map((t) => t.command).sort(), `two tasks of benchmarks/budgets.json name ${AC[6]}: ${SHEETS.join(' ')} and ${PLAIN.join(' ')}`).toEqual([PLAIN, SHEETS]);
  expect(mine.find((t) => t.command[2] === 'sheets')!.limits?.p50Ms, 'the sheets task\'s limit is 2 s or less').toBeLessThanOrEqual(2_000);
  const load = loadavg()[0]!.toFixed(2);
  const sheets = reading(SHEETS);
  const plain = reading(PLAIN);
  expect(plain.work, 'the plain piece reports its work, which the window compares with the merge base\'s').toBeTruthy();
  console.log(`${AC[6]}: one reading here at load ${load}: twelve sheets ${(sheets.ms / 1000).toFixed(2)} s; the plain piece ${(plain.ms / 1000).toFixed(2)} s, work ${JSON.stringify(plain.work)}`);
  inconclusive(`the budgets are measured only in the scheduled budget window at the merged commit against its merge base; this reading, ${(sheets.ms / 1000).toFixed(2)} s for the twelve sheets at load ${load}, is not that measurement`);
}, TIMEOUT);
