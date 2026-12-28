import { describe, expect, test } from 'vitest';
import { askKinds, askLogic, ceilingFailures, list, obj, stepFuel, TIMEOUT, type Host, type JsonObject } from '../546-redraft-5364b/surface.ts';
import { sightPiece, UNITS } from './sight.ts';

const CLASS = 'data_view';
const HZ = 60;
const STEPS = 12;

function ceilings(): Record<Host, number> {
  const table = obj(askKinds('step_ceilings')['step_ceilings'], 'step_ceilings');
  return obj(obj(table[String(HZ)], `${HZ} Hz`)[CLASS], CLASS) as unknown as Record<Host, number>;
}

function copyOf(piece: JsonObject): JsonObject[] {
  const [bake] = askLogic([{ call: 'bake', piece, steps: STEPS, arrays: ['sight.fog', 'sight.seen'] }]);
  expect(bake!['ok'], `a copy bakes: ${JSON.stringify(bake).slice(0, 800)}`).toBe(true);
  return list(bake!['steps'], 'steps').map((s) => obj(s, 'a step'));
}

describe('#959.5f8a3deb a side\'s sight rebuilt over 3 steps keeps every step under the step ceiling on the app and the web, and copies agree', () => {
  test('300 eye units on a 1,025 square plate rebuilt over 3 steps pass logic.budget on the app and the web at every step and two copies agree on every grid and seen bit, while a rebuild over 1 step fails on the web, naming the step and the ceiling', () => {
    const ceiling = ceilings();
    const spread = sightPiece(CLASS, HZ, 3);
    const [spreadBake, spreadBudget] = askLogic([
      { call: 'bake', piece: spread, steps: STEPS, arrays: ['sight.seen'] },
      { call: 'budget', piece: spread, steps: STEPS, on: ['app', 'web'] },
    ]);
    const fuel = stepFuel(spreadBake!, 'sight');
    expect(fuel.size, 'every step ran').toBe(STEPS);
    for (const [k, f] of fuel) expect(f, `step ${k} fits the web ceiling ${ceiling.web}`).toBeLessThanOrEqual(ceiling.web);
    expect(spreadBudget!['failures'], 'logic.budget fails no step of the rebuild over 3 steps').toEqual([]);
    expect(spreadBudget!['verdict'], 'with web, logic.budget waits only for the player\'s timed run').toBe('BLOCKED');

    const first = copyOf(spread);
    const second = copyOf(spread);
    expect(second.length, 'both copies ran every step').toBe(first.length);
    first.forEach((row, i) => {
      const other = second[i]!;
      const hash = (r: JsonObject): unknown => obj(obj(r['items'], 'items')['sight'], 'sight')['hash'];
      expect(hash(other), `step ${String(row['step'])}: the copies' full-state hashes agree`).toBe(hash(row));
      expect(other['arrays'], `step ${String(row['step'])}: the copies agree on every fog cell and seen bit`).toEqual(row['arrays']);
    });
    const seen = list(obj(first.at(-1)!['arrays'], 'arrays')['sight.seen'], 'sight.seen');
    expect(seen.length, 'a seen word a unit').toBe(UNITS);
    expect(seen.every((v) => v !== 0), 'every unit is seen by its own side').toBe(true);

    const planted = sightPiece(CLASS, HZ, 1);
    const [plantedBake, plantedBudget] = askLogic([
      { call: 'bake', piece: planted, steps: STEPS, arrays: ['sight.seen'] },
      { call: 'budget', piece: planted, steps: STEPS, on: ['app', 'web'] },
    ]);
    const plantedFuel = stepFuel(plantedBake!, 'sight');
    const over = [...plantedFuel].filter(([, f]) => f > ceiling.web);
    expect(over.length, 'the rebuild over 1 step passes the web ceiling').toBeGreaterThan(0);
    expect(plantedBudget!['verdict'], 'logic.budget fails the rebuild over 1 step').toBe('FAIL');
    expect(ceilingFailures(plantedBudget!).filter((f) => f.host === 'web'), 'each web failure names the step and the ceiling')
      .toEqual(over.map(([step, f]) => ({ step, host: 'web', ceiling: ceiling.web, fuel: f })));
  }, TIMEOUT);
});
