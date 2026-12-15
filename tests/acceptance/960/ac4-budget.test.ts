import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { budgetsText, budgetsTextAt } from '../../../scripts/budget-tasks.mjs';
import { FIELD, above, fieldHp, stage, writeBattle } from './fixtures.ts';
import {
  AC, CRITERION, REPO, TIMEOUT, bandsOf, barsOf, binOf, frameAt, framesOf, iconOnly, inconclusive, median, prebuild, requireMetal, runView,
  show, useTemp, viewCall, type JsonObject,
} from './helpers.ts';

prebuild(['deep-gpu']);
const temp = useTemp();
const TASK = {
  id: 'canvas-battlefield', command: ['node', 'benchmarks/canvas.mjs', 'battlefield'], margin: 0.5,
  targets: { battlefield_gpu_ms: 10, battlefield_cpu_ms: 4 },
};
const FRAMES = 120;

interface Task { id: string; command?: string[]; margin?: number; targets?: JsonObject; criteria?: string[]; initialReason?: string }

async function recordGaps(): Promise<string[]> {
  const gaps: string[] = [];
  const current = JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))) as { tasks: Task[] };
  const task = current.tasks.find((t) => t.id === TASK.id);
  if (!task) return [`benchmarks/budgets.json has no task ${TASK.id} for the budget window to measure`];
  for (const key of ['command', 'margin', 'targets'] as const) if (JSON.stringify(task[key]) !== JSON.stringify(TASK[key])) gaps.push(`${TASK.id}.${key} is ${show(task[key])}, not ${show(TASK[key])}`);
  if (!(task.criteria ?? []).includes(CRITERION[4])) gaps.push(`${TASK.id}.criteria doesn't name ${CRITERION[4]}, so the budget window can't close it`);
  if (!/#960\b/.test(task.initialReason ?? '')) gaps.push(`${TASK.id}.initialReason doesn't name #960`);
  const commit = execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' }).trim();
  const base = JSON.parse(budgetsTextAt(REPO, commit)) as unknown;
  const { validateBudgets } = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as { validateBudgets(current: unknown, base: unknown): unknown };
  try { validateBudgets(current, base); } catch (e) { gaps.push(`the lane's validator refuses benchmarks/budgets.json against the merge base's: ${(e as Error).message}`); }
  return gaps;
}

describe(`${AC[4]} the frame budget with 2,000 units, icons and bars`, () => {
  it(`${AC[4]} 2,000 units with icons and bars at 1080p are a budget task naming this criterion at 10 ms of GPU and 4 ms of CPU a frame, measured only in the budget window on a reference Mac against the merge base, never PASS here`, async () => {
    const gaps = await recordGaps();
    expect(gaps, 'the budget window\'s task for this criterion').toEqual([]);
    requireMetal();
    const out = temp();
    const s = stage(out, 'field');
    const doc = writeBattle(out, 'battlefield', s, 'field', above(3000, 40), true);
    const [shown, timed] = runView(binOf('deep-gpu'), out, [
      viewCall({ doc, assets: s.assets, evaluate: ['items/army/bands', 'items/health/bars'] }),
      viewCall({ doc, assets: s.assets, frames: FRAMES, timings: true }),
    ], 'AC4 the battlefield');
    const first = frameAt(framesOf(shown!, 'the battlefield'), 0, 'the battlefield');
    const icons = bandsOf(first, 'army', 'the battlefield').filter((b) => b !== null && iconOnly(b)).length;
    const bars = barsOf(first, 'health', 'the battlefield').filter((b) => b !== null && b.shown).length;
    const damaged = Array.from({ length: FIELD.n }, (_, i) => fieldHp(i, 0)).filter((hp) => hp < 0.99).length;
    expect(icons, 'the battlefield draws 2,000 icons').toBe(FIELD.n);
    expect(bars, `the battlefield draws a health bar on each of its ${damaged} damaged units`).toBe(damaged);
    const frames = framesOf(timed!, 'the battlefield, timed');
    expect(frames.length, `${FRAMES} frames`).toBe(FRAMES);
    const gpu = frames.map((f) => f.gpuMs);
    const cpu = frames.map((f) => f.raw['cpu_ms']);
    expect(gpu.every((v) => typeof v === 'number') && cpu.every((v) => typeof v === 'number'), 'every frame carries its GPU and CPU time').toBe(true);
    const reading = `median gpu_ms ${median(gpu as number[]).toFixed(3)}, cpu_ms ${median(cpu as number[]).toFixed(3)} over ${FRAMES} frames on this debug build`;
    console.log(`${AC[4]}: ${reading}`);
    inconclusive(`the limits, 10 ms of GPU and 4 ms of CPU a frame at 1080p, are measured only by the scheduled budget window on a reference Mac at the merged commit against its merge base (task ${TASK.id}); until it closes #960 this criterion is unmeasured (${reading})`);
  }, 2 * TIMEOUT);
});
