import { describe, expect, test } from 'vitest';
import { DROP_STEPS, DROP_WORLD, dropScene } from '../1921/helpers.ts';
import { LIMIT_MS, hostTriple, reportFailures, timedFailures } from '../2011/helpers.ts';
import { BASE_TIMEOUT, baseBin, budget, comparedFailures, show, stepTimes, withBase, type BudgetRequest, type JsonObject } from '../2317/helpers.ts';

const AC7 = 'AC7 #4232.604252ef';

withBase();

const ms = (runs: number[]): string => runs.map((r) => r.toFixed(3)).join(', ');

function everyPairInARow(scene: JsonObject): JsonObject {
  const worlds = scene['worlds'] as JsonObject;
  const world = worlds[DROP_WORLD] as JsonObject;
  const ids = Object.keys(world['contact_materials'] as JsonObject).sort();
  const rows = ids.flatMap((a, i) => ids.slice(i).map((b) => ({ between: [a, b], friction: 0.4, restitution: 0.1 })));
  return { ...scene, worlds: { ...worlds, [DROP_WORLD]: { ...world, contact_pairs: rows } } };
}

function listedFailures(report: JsonObject): string[] {
  const { app, after } = stepTimes(report);
  if (!after) return [`hosts.app.after is ${show(app['after'])}, not {p50, p95}: five runs' step p50s and five runs' step p95s, ms`];
  const out: string[] = [];
  after.p50.forEach((p, i) => { if (!(p <= after.p95[i]!)) out.push(`hosts.app.after: run ${i + 1}'s p50, ${p} ms, is over its p95, ${after.p95[i]!} ms`); });
  if (JSON.stringify(after.p95) !== JSON.stringify(app['runs'])) out.push(`hosts.app.after.p95 is ${show(after.p95)}, not hosts.app.runs, ${show(app['runs'])}`);
  return out;
}

describe(`${AC7} the 800-body world's step budget on the reference Mac with no rows and with every pair in a row`, () => {
  test(`${AC7} with no rows the 800-body world stays under its budget.step_p95, its step times listed beside the merge base's`, () => {
    const { sha, bin } = baseBin();
    const triple = hostTriple();
    const run = budget({ scene: dropScene(), world: DROP_WORLD, steps: DROP_STEPS, reference_mac: { app: true, web: false }, before: bin });
    expect(run.problem, 'node scripts/physics-budget.mjs answers one report').toBe('');
    const { app, before, after } = stepTimes(run.report);
    if (before && after) console.log(`${AC7}: no rows, ms: p50 ${ms(before.p50)} on the merge base ${sha.slice(0, 12)} and ${ms(after.p50)} here; p95 ${ms(before.p95)} and ${ms(after.p95)}`);
    const failures = [...reportFailures(run.report), ...timedFailures(run.report, 'app', DROP_STEPS, triple), ...comparedFailures(run.report)];
    expect(failures, `the report on the 800-body world with no rows:\n  ${failures.join('\n  ')}`).toEqual([]);
    const runs = `runs ${show(app['runs'])} ms against ${LIMIT_MS} ms; ${String(app['reason'] ?? '')}`;
    const inconclusive = app['verdict'] === 'INCONCLUSIVE' ? 'INCONCLUSIVE: a reading, not a budget result, and not a pass: ' : '';
    expect(app['verdict'], `${inconclusive}the 800-body world with no rows stays under its budget.step_p95 in every run: ${runs}`).toBe('PASS');
  }, BASE_TIMEOUT);

  test(`${AC7} with every pair of the 800-body world in a row the report lists the step's p50 and p95`, () => {
    const triple = hostTriple();
    const scene = everyPairInARow(dropScene());
    const request: Omit<BudgetRequest, 'before'> = { scene, world: DROP_WORLD, steps: DROP_STEPS, reference_mac: { app: true, web: false } };
    const run = budget(request as BudgetRequest);
    expect(run.problem, 'node scripts/physics-budget.mjs answers one report on the world with every pair in a row').toBe('');
    const { app, after } = stepTimes(run.report);
    if (after) console.log(`${AC7}: every pair in a row, ms: p50 ${ms(after.p50)}; p95 ${ms(after.p95)}`);
    const failures = [...reportFailures(run.report), ...timedFailures(run.report, 'app', DROP_STEPS, triple), ...listedFailures(run.report)];
    expect(failures, `the report on the 800-body world with every pair in a row:\n  ${failures.join('\n  ')}`).toEqual([]);
    const inconclusive = app['verdict'] === 'INCONCLUSIVE' ? 'INCONCLUSIVE: ' : '';
    expect(['PASS', 'FAIL'], `${inconclusive}the step times with every pair in a row were read on the reference Mac: ${show(app['reason'])}`).toContain(app['verdict']);
  }, BASE_TIMEOUT);
});
