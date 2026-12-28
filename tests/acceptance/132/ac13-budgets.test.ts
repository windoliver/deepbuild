import { describe, expect, it } from 'vitest';
import { checkpointsOf } from '../522/helpers.ts';
import {
  BREAKABLE_TASK, CRITERIA, TIMEOUT, ask, bakeCall, breakableOf, doc, inconclusive, isObject, judgeTask, load, none, prebuild, recordFailures, shotWallWorld,
  show, standing, useTemp, wallAsset,
} from './helpers.ts';

prebuild();
const temp = useTemp();
const ID = CRITERIA[13];
const STEPS = 480;

describe(`${ID} the breaking wall, its checkpoints and the dummy within their budgets, against the merge base`, () => {
  it(`${ID} recorded for the budget window; the wall's checkpoints grow at most 4 KB a released piece and 12 B a bond under stress loading; on a reference Mac at rest the task's judge passes`, async () => {
    const start = load();
    none(await recordFailures(BREAKABLE_TASK, ID), `benchmarks/budgets.json records ${BREAKABLE_TASK.id} for the budget window`);
    const bonds = wallAsset().bonds.length;
    const [contact, stress] = ask([bakeCall(doc(shotWallWorld('contact')), STEPS, { store: temp(), every: STEPS }), bakeCall(doc(shotWallWorld('stress')), STEPS, { store: temp(), every: STEPS })]);
    const failures: string[] = [];
    for (const [name, reply] of [['contact', contact], ['stress', stress]] as const) {
      const kept = checkpointsOf(reply, `the ${name}-loaded wall`);
      const run = breakableOf(reply, 'wall', STEPS + 1, `the ${name}-loaded wall`);
      const intact = kept.find((c) => c.step === 0);
      expect(intact, `the ${name}-loaded wall keeps a checkpoint at step 0`).toBeDefined();
      expect(Math.max(...kept.map((c) => run.active[c.step]!)), `the ${name}-loaded wall has released pieces at a checkpoint`).toBeGreaterThan(0);
      for (const c of kept) {
        const grown = c.bytes - intact!.bytes;
        if (grown > 4096 * run.active[c.step]!) failures.push(`the ${name}-loaded wall's checkpoint at step ${c.step} is ${grown} B past the intact wall's with ${run.active[c.step]} released pieces`);
      }
    }
    const [c0, s0] = [checkpointsOf(contact, 'contact')[0]!, checkpointsOf(stress, 'stress')[0]!];
    if (s0.bytes - c0.bytes > 12 * bonds) failures.push(`stress loading adds ${s0.bytes - c0.bytes} B to the intact wall's checkpoint, past 12 B for each of its ${bonds} bonds`);
    none(failures, 'the checkpoints stay within their budget');

    const here = await standing({ start, end: load() });
    if (here.status !== 'PASS') inconclusive(`the budgets are judged only on a reference Mac at rest: ${here.reason}`);
    const judged = await judgeTask(BREAKABLE_TASK);
    const targets = isObject(judged['targets']) ? judged['targets'] : {};
    expect(Object.keys(targets).sort(), `the task's judge judges each target: ${show(judged)}`).toEqual(Object.keys(BREAKABLE_TASK.targets).sort());
    expect(judged['status'], `the task's judge: ${show(judged)}`).not.toBe('FAIL');
    if (judged['status'] !== 'PASS') inconclusive(`the task's judge reads ${String(judged['status'])}: ${show(judged)}`);
  }, 4 * TIMEOUT);
});
