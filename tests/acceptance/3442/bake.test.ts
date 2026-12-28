import { expect, it } from 'vitest';
import {
  CRITERIA, MAC15_7, MAC17_10, TEST_MS, THREE, brief, budgetCall, budgetOf, expectNoProblems, expectProblemNaming, logicAnswers, prebuild,
  recordOf, type Budget,
} from './helpers.ts';
import { bakeCall } from './kit.ts';
import { burn, burnParams, isObject, pieceOf } from './programs.ts';

prebuild();

const TARGET = 9_000_000;
const CEILING = 7_500_000;
const ID = 'heavy';
const HEAVY_STEP = 1;

function fuelLine(): { a: number; b: number } {
  const counts = [0, 1_000, 101_000];
  const piece = pieceOf({ line: { program: burn(counts), params: burnParams(60) } }, { seed: 3442, class: 'work_product' });
  const [reply] = logicAnswers([bakeCall(piece, 3)]);
  expect(reply!['ok'], `the calibration bake runs: ${brief(reply)}`).toBe(true);
  const steps = Array.isArray(reply!['steps']) ? reply!['steps'] : [];
  const fuel = [0, 1, 2].map((k) => {
    const s = steps.find((x) => isObject(x) && x['step'] === k);
    const items = isObject(s) && isObject(s['items']) ? s['items'] : {};
    const row = items['line'];
    return isObject(row) && typeof row['fuel'] === 'number' ? row['fuel'] : Number.NaN;
  });
  const [f0, f1, f2] = fuel as [number, number, number];
  const a = (f2 - f1) / 100_000;
  expect(a > 0 && Number.isInteger(a) && f1 - f0 === 1_000 * a, `the loop's fuel is linear in its count (fuel ${fuel.join(', ')})`).toBe(true);
  return { a, b: f0 };
}

function bakeProblems(b: Budget, fuel: number, mac: string): string[] {
  const out: string[] = [];
  if (b.verdict !== 'FAIL') out.push(`logic.budget reads ${b.verdict} on the app, where step ${HEAVY_STEP} of ${ID} uses ${fuel} fuel past the ceiling ${CEILING}`);
  const ceiling = b.failures.filter((f) => f.rule === 'ceiling').map((f) => ({ item: f.item, step: f.step, host: f.host, fuel: f.fuel, ceiling: f.ceiling, mac: f.mac }));
  const want = [{ item: ID, step: HEAVY_STEP, host: 'app', fuel, ceiling: CEILING, mac }];
  if (JSON.stringify(ceiling) !== JSON.stringify(want)) {
    out.push(`logic.budget's ceiling failures aren't exactly one naming ${ID}, step ${HEAVY_STEP}, host app, its fuel ${fuel}, the ceiling ${CEILING} and the Mac ${mac}: ${JSON.stringify(ceiling)}`);
  }
  return out;
}

it(`${CRITERIA.bake} under the record of 0.25, 0.40 and 0.37, a work product's bake whose busiest step uses 9,000,000 fuel at 60 Hz fails logic.budget on the app, naming the step, its fuel, the ceiling 7,500,000 and Mac15,7; the merge base's rule passes it`, () => {
  const { a, b } = fuelLine();
  const n = Math.round((TARGET - b) / a);
  const piece = pieceOf({ [ID]: { program: burn([10, n, 10]), params: burnParams(60) } }, { seed: 3442, class: 'work_product' });

  const [reply] = logicAnswers([budgetCall(piece, 3, ['app'])], recordOf(THREE));
  const got = budgetOf(reply!, 'logic.budget of the 9,000,000-fuel bake under the three readings');
  const row = got.items[ID];
  expect([row?.step, typeof row?.fuel === 'number' && Math.abs(row.fuel - TARGET) <= a / 2], `the bake's busiest step is step ${HEAVY_STEP} at 9,000,000 fuel, within one loop (${a}): ${JSON.stringify(row)}`).toEqual([HEAVY_STEP, true]);
  const fuel = row!.fuel as number;
  expectNoProblems(bakeProblems(got, fuel, MAC15_7.model), 'logic.budget on the app of the 9,000,000-fuel bake, under the three readings');

  const [base] = logicAnswers([budgetCall(piece, 3, ['app'])], recordOf([MAC17_10]));
  expectProblemNaming(bakeProblems(budgetOf(base!, 'logic.budget of the same bake by the merge base\'s one reading'), fuel, MAC15_7.model), ['reads PASS'], 'the merge base\'s rule, one reading of 0.25 ns per fuel unit, planted');
}, TEST_MS);
