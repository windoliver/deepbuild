import { expect, it } from 'vitest';
import { APP_60_2MS, TEST_MS, WEB_60_2MS, bakeRows, brief, budgetCall, budgetOf, ceilingFailures, logicAnswers, stepCeilings } from '../546-redraft-5364/deep.ts';
import { CLASS, HZ, UNITS, firstParty, sightPiece } from './sense.ts';

const ID = '#959.5f8a3deb';
const STEPS = 9;

it(`${ID} 300 eyes on a 1,025 by 1,025 plate rebuilt over 3 steps pass logic.budget on app and web at every step and two copies agree on every grid and seen bit; rebuilt over 1 step they fail on the web, naming the step and the ceiling`, () => {
  const table = stepCeilings();
  expect(table[String(HZ)]?.[CLASS], 'the data view class\'s 60 Hz ceilings').toEqual({ app: APP_60_2MS, web: WEB_60_2MS });
  const s = firstParty();
  const spread3 = sightPiece(s, 3);
  const arrays = ['sense.fog', 'sense.seen'];
  const bake = { call: 'bake', piece: spread3, track: [], steps: STEPS, arrays };
  const [first, judged] = logicAnswers([bake, budgetCall(spread3, STEPS, ['app', 'web'])]);
  const [second] = logicAnswers([bake]);
  const a = bakeRows(first!, 'sense', 'the first copy\'s bake');
  const b = bakeRows(second!, 'sense', 'the second copy\'s bake');
  expect(a.map((r) => r.step), 'the bake runs every step').toEqual(Array.from({ length: STEPS }, (_, k) => k));
  const seen = a[STEPS - 1]!.arrays['sense.seen'];
  expect(Array.isArray(seen) && seen.length === UNITS && seen.every((v) => typeof v === 'number' && v !== 0), 'every unit is seen by its own side at least').toBe(true);
  const differs = a.flatMap((r, i) => arrays.filter((n) => JSON.stringify(r.arrays[n]) !== JSON.stringify(b[i]?.arrays[n])).map((n) => `step ${r.step}: ${n}`));
  expect(differs, 'two copies agree on every grid and seen bit at every step').toEqual([]);
  const over = a.filter((r) => r.fuel > Math.min(APP_60_2MS, WEB_60_2MS)).map((r) => `step ${r.step}: ${r.fuel}`);
  expect(over, `every step of the 3-step rebuild is under both ceilings (fuel ${a.map((r) => r.fuel).join(', ')})`).toEqual([]);
  const passing = budgetOf(judged!, 'logic.budget of the 3-step rebuild');
  expect([passing.verdict, passing.failures], 'logic.budget fails no step on either host; the web stays BLOCKED until the player\'s timed run').toEqual(['BLOCKED', []]);

  const spread1 = sightPiece(s, 1);
  const [planted] = logicAnswers([budgetCall(spread1, STEPS, ['app', 'web'])]);
  const web = ceilingFailures(budgetOf(planted!, 'logic.budget of the rebuild over 1 step')).filter((f) => f.host === 'web');
  expect(web.length, `logic.budget fails the rebuild over 1 step on the web: ${brief(planted)}`).toBeGreaterThan(0);
  expect(web.every((f) => f.item === 'sense' && typeof f.step === 'number' && f.ceiling === WEB_60_2MS && typeof f.fuel === 'number' && f.fuel > WEB_60_2MS), `each web failure names the step and the ceiling ${WEB_60_2MS}: ${brief(web)}`).toBe(true);
}, TEST_MS);
