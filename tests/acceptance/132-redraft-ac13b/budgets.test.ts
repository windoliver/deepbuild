import { describe, expect, it } from 'vitest';
import {
  BREAKABLE_TASK, CRITERIA, TIMEOUT, ask, bakeCall, breakableOf, doc, inconclusive, isObject, judgeTask, load, none, prebuild,
  recordFailures, show, shotWallWorld, standing, useTemp, wallAsset, type JsonObject,
} from '../132/helpers.ts';
import { checkpointsOf } from '../522/helpers.ts';

prebuild();
const temp = useTemp();
const ID = CRITERIA[13];
const STEPS = 240;
const EVERY = 10;
const BYTES_PER_ACTIVE_PIECE = 4096;
const BYTES_PER_BOND = 12;
const WALL = 'wall';

const everyTenSteps = (loading: 'contact' | 'stress'): JsonObject => ({ ...shotWallWorld(loading), checkpoint: { every: EVERY } });

interface Kept { step: number; bytes: number; active: number }
function keptWithActive(reply: JsonObject | undefined, what: string): Kept[] {
  const run = breakableOf(reply, WALL, STEPS + 1, what);
  const kept = checkpointsOf(reply, what);
  expect(kept.length, `${what} keeps checkpoints`).toBeGreaterThan(0);
  return kept.map((c) => ({ step: c.step, bytes: c.bytes, active: run.active[c.step]! }));
}

function overBudget(kept: Kept[], intact: number, bonds: number, what: string): string[] {
  const perBond = bonds * BYTES_PER_BOND;
  return kept.flatMap((c) => {
    const allowed = intact + BYTES_PER_ACTIVE_PIECE * c.active + perBond;
    return c.bytes > allowed
      ? [`${what}: the checkpoint at step ${c.step} holds ${c.bytes} B with ${c.active} active pieces, over ${allowed} B (the intact wall's ${intact} B, 4,096 B per active piece${perBond ? `, 12 B for each of its ${bonds} bonds` : ''})`]
      : [];
  });
}

describe(`${ID} a 300-piece wall's budgets: its step while breaking, its checkpoints per active piece and per bond, and a 15-body dummy's step`, () => {
  it(`${ID} the shot 300-piece wall's checkpoints while breaking stay under 4 KB per active piece over the intact wall's, plus 12 B per bond with stress loading`, () => {
    const bonds = wallAsset().bonds.length;
    const [contact, stress] = ask([
      bakeCall(doc(everyTenSteps('contact')), STEPS, { store: temp() }),
      bakeCall(doc(everyTenSteps('stress')), STEPS, { store: temp() }),
    ]);
    const underContact = keptWithActive(contact, 'the contact-loaded wall\'s bake');
    const underStress = keptWithActive(stress, 'the stress-loaded wall\'s bake');

    const first = underContact.find((c) => c.step === EVERY);
    expect(first, `the contact-loaded wall's bake keeps its checkpoint at step ${EVERY}, before the shots reach the wall`).toBeDefined();
    expect(first!.active, `no piece of the contact-loaded wall is released at step ${EVERY}, before the shots reach it`).toBe(0);
    expect(Math.max(...underContact.map((c) => c.active)), 'the contact-loaded wall breaks within the bake: a checkpoint holds released pieces').toBeGreaterThan(0);
    expect(Math.max(...underStress.map((c) => c.active)), 'the stress-loaded wall breaks within the bake: a checkpoint holds released pieces').toBeGreaterThan(0);

    none(overBudget(underContact, first!.bytes, 0, 'under load: contact'), 'every kept checkpoint of the contact-loaded wall is within 4 KB per active piece of the intact wall\'s');
    none(overBudget(underStress, first!.bytes, bonds, 'under load: stress'), `every kept checkpoint of the stress-loaded wall is within 4 KB per active piece and 12 B for each of its ${bonds} bonds of the intact wall's`);
  }, TIMEOUT);

  it(`${ID} recorded for the budget window against the merge base, and on a reference Mac at rest the task's judge holds the wall's 120 Hz step under 2 ms while breaking, under 3 ms with stress loading at 12 iterations, and the 15-body dummy's under 0.1 ms`, async () => {
    const start = load();
    none(await recordFailures(BREAKABLE_TASK, ID), `benchmarks/tasks records ${BREAKABLE_TASK.id} with the issue's targets for the budget window`);
    const here = await standing({ start, end: load() });
    if (here.status !== 'PASS') inconclusive(`the budgets are judged only on a reference Mac at rest: ${here.reason}`);
    const judged = await judgeTask(BREAKABLE_TASK);
    const targets = isObject(judged['targets']) ? judged['targets'] : {};
    expect(Object.keys(targets).sort(), `the task's judge judges each of the issue's five targets: ${show(judged)}`).toEqual(Object.keys(BREAKABLE_TASK.targets).sort());
    const limits = Object.fromEntries(Object.entries(targets).map(([k, t]) => [k, isObject(t) ? t['limit'] : null]));
    expect(limits, `the task's judge holds each target to the issue's number: ${show(judged)}`).toEqual(BREAKABLE_TASK.targets);
    expect(judged['status'], `the task's judge: ${show(judged)}`).not.toBe('FAIL');
    if (judged['status'] !== 'PASS') inconclusive(`the task's judge reads ${String(judged['status'])}: ${show(judged)}`);
  }, 2 * TIMEOUT);
});
