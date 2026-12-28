import { describe, expect, test } from 'vitest';
import {
  askKinds, askLogic, burnerByStep, burnOfOneTurn, ceilingFailures, FUEL_CAP, list, obj, pieceOf, stepFuel, TIMEOUT, turnsFor,
  type Host, type JsonObject,
} from './surface.ts';

const HZ = 120;

function figureCeilings(): Record<Host, number> {
  const table = obj(askKinds('step_ceilings')['step_ceilings'], 'step_ceilings');
  return obj(obj(table[String(HZ)], `${HZ} Hz`)['figure'], 'figure') as unknown as Record<Host, number>;
}

function figurePiece(targets: number[]): JsonObject {
  const program = burnerByStep(targets.map((t) => turnsFor(t, burn())));
  return pieceOf('figure', { burn: { program: program.sha, step_rate: HZ, writes: { k: { type: 'i32' } }, budget: { fuel: FUEL_CAP } } }, [program]);
}

let calibrated: ReturnType<typeof burnOfOneTurn> | undefined;
const burn = (): ReturnType<typeof burnOfOneTurn> => (calibrated ??= burnOfOneTurn());

describe('#546.73b1f110 with on app and web, logic.budget holds a figure step to each host\'s ceiling from the bake\'s fuel alone', () => {
  test('a figure step between the web and app ceilings passes on the app and fails on the web, naming the step, the host web and the ceiling', () => {
    const ceiling = figureCeilings();
    expect(ceiling.web, `the figure class's web ceiling at ${HZ} Hz lies below its app ceiling`).toBeLessThan(ceiling.app);
    const between = Math.floor((ceiling.app + ceiling.web) / 2);
    const piece = figurePiece([1_000_000, 1_000_000, between, 1_000_000, 1_000_000, 1_000_000]);
    const steps = 6;
    const [bake, onApp, onBoth] = askLogic([
      { call: 'bake', piece, steps },
      { call: 'budget', piece, steps, on: ['app'], fuel_share: 1 },
      { call: 'budget', piece, steps, on: ['app', 'web'], fuel_share: 1 },
    ]);
    const fuel = stepFuel(bake!, 'burn');
    const heavy = [...fuel].filter(([, f]) => f > ceiling.web);
    expect(heavy.length, 'one step passes the web ceiling').toBe(1);
    const [step, used] = heavy[0]!;
    expect(used, `step ${step} stays under the app ceiling`).toBeLessThanOrEqual(ceiling.app);
    expect(onApp!['verdict'], `on the app alone the step passes: ${JSON.stringify(onApp!['failures'])}`).toBe('PASS');
    expect(onBoth!['verdict'], 'with on app and web the piece fails').toBe('FAIL');
    expect(ceilingFailures(onBoth!), 'the one failure names the step, the host web and the ceiling, with the bake\'s fuel')
      .toEqual([{ step, host: 'web', ceiling: ceiling.web, fuel: used }]);
  }, TIMEOUT);

  test('a figure piece whose steps all fit both ceilings reads BLOCKED on the web until the player\'s timed run, never PASS', () => {
    const piece = figurePiece([1_000_000, 2_000_000, 3_000_000, 1_000_000]);
    const [budget] = askLogic([{ call: 'budget', piece, steps: 4, on: ['app', 'web'], fuel_share: 1 }]);
    expect(budget!['failures'], 'no step fails').toEqual([]);
    expect(budget!['verdict'], 'logic.budget on the web reads BLOCKED from fuel alone, naming the host web').toBe('BLOCKED');
    expect(list(budget!['blocked'], 'blocked').map((b) => obj(b, 'a block')['host']), 'the one block names the host web').toEqual(['web']);
  }, TIMEOUT);
});
