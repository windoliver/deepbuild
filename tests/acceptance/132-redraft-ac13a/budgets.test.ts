import { describe, expect, it } from 'vitest';
import {
  BREAKABLE_TASK, CRITERIA, TIMEOUT, ask, bakeCall, breakableOf, doc, hashesOf, inconclusive, isObject, judgeTask, load, none, obj, prebuild,
  recordFailures, show, shotWallWorld, standing, useTemp, wallAsset,
} from '../132/helpers.ts';
import { checkpointsOf } from '../522/helpers.ts';

prebuild();
const temp = useTemp();
const ID = CRITERIA[13];
const STEPS = 240;
const PIECE_BYTES = 4096;
const BOND_BYTES = 12;

function checkpointsOverBudget(loading: 'contact' | 'stress'): string[] {
  const w = shotWallWorld(loading);
  const what = `the shot 300-piece wall under load: ${loading}`;
  const [baked] = ask([bakeCall(doc(w), STEPS, { store: temp(), checkpoints: true })], { where: what });
  const run = breakableOf(baked, 'wall', hashesOf(baked, what).length, what);
  const kept = checkpointsOf(baked, what);
  expect(kept.length, `${what} keeps checkpoints over its ${STEPS} steps`).toBeGreaterThan(0);
  expect(kept.some((c) => (run.active[c.step] ?? 0) > 0), `${what} keeps a checkpoint while breaking, with pieces released: ${show(kept.map((c) => ({ step: c.step, active: run.active[c.step] ?? null })))}`).toBe(true);
  const bodies = Object.keys(obj(w['bodies'], `${what}: bodies`)).length;
  const bonds = loading === 'stress' ? wallAsset().bonds.length : 0;
  return kept.flatMap((c) => {
    const active = run.active[c.step];
    if (active === undefined) return [`${what}: checkpoint at step ${c.step} has no active count`];
    const limit = PIECE_BYTES * (active + 1 + bodies) + BOND_BYTES * bonds;
    return c.bytes <= limit ? [] : [`${what}: checkpoint at step ${c.step} holds ${c.bytes} B with ${active} active pieces, over ${limit} B (4 KB for each of ${active} active pieces, the unbroken rest and ${bodies} other bodies${bonds ? `, plus 12 B for each of ${bonds} bonds` : ''})`];
  });
}

describe(`${ID} the breaking 300-piece wall and the 15-body dummy within their budgets, compared with the merge base`, () => {
  it(`${ID} the shot 300-piece wall's kept checkpoints stay under 4 KB per active piece, plus 12 B per bond under stress loading at 12 iterations`, () => {
    none([...checkpointsOverBudget('contact'), ...checkpointsOverBudget('stress')], 'the breaking wall\'s checkpoints within 4 KB per active piece (plus 12 B per bond under stress loading)');
  }, TIMEOUT);

  it(`${ID} recorded for the budget window against the merge base, and on a reference Mac at rest the breaking wall steps under 2 ms, under 3 ms with stress loading at 12 iterations, and the 15-body dummy under 0.1 ms`, async () => {
    const start = load();
    none(await recordFailures(BREAKABLE_TASK, ID), `the budget record holds ${BREAKABLE_TASK.id} for the budget window`);
    const here = await standing({ start, end: load() });
    if (here.status !== 'PASS') inconclusive(`the budgets are judged only on a reference Mac at rest: ${here.reason}`);
    const judged = await judgeTask(BREAKABLE_TASK);
    const targets = isObject(judged['targets']) ? judged['targets'] : {};
    expect(Object.keys(targets).sort(), `the task's judge judges every target: ${show(judged)}`).toEqual(Object.keys(BREAKABLE_TASK.targets).sort());
    expect(judged['status'], `the task's judge: ${show(judged)}`).not.toBe('FAIL');
    if (judged['status'] !== 'PASS') inconclusive(`the task's judge reads ${String(judged['status'])}: ${show(judged)}`);
  }, 2 * TIMEOUT);
});
