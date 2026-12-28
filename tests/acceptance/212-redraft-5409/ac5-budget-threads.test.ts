import { describe, expect, it } from 'vitest';
import {
  bakeCall, bakedOf, brief, budgetCall, criticalPath, expectNoProblems, isObject, logicAnswers, logicDebug, parallelOf, pieceOf, prebuild, titlePrefix,
  type JsonObject,
} from '../212-redraft-3975/helpers.ts';
import { burnWrites } from '../212/programs.ts';
import { BURNS_AT_ADR_0096, blockFuelAtAdr0096, programOf, stepOrJoinFuelAtAdr0096 } from './programs.ts';

prebuild(logicDebug);
const ID = titlePrefix(5);
const TEST_LIMIT_MS = 10 * 60_000;
const ITEM = 'crowd';
const STEPS = 4;
const BLOCKS = 8;
const STEP_RATE = 240;
const SHOWPIECE_FRAME_CPU_NS = 4_000_000;
const SHOWPIECE_THREADS_UNDER_WORKER_BUFFERS = 4;
const HEAVY = BURNS_AT_ADR_0096.heavy;
const FUEL = {
  step: stepOrJoinFuelAtAdr0096(HEAVY.stepTurns),
  join: stepOrJoinFuelAtAdr0096(HEAVY.joinTurns),
  stepAndJoin: stepOrJoinFuelAtAdr0096(HEAVY.stepTurns) + stepOrJoinFuelAtAdr0096(HEAVY.joinTurns),
  block: blockFuelAtAdr0096(HEAVY),
  whole: stepOrJoinFuelAtAdr0096(HEAVY.stepTurns) + stepOrJoinFuelAtAdr0096(HEAVY.joinTurns) + BLOCKS * blockFuelAtAdr0096(HEAVY),
};
const ISSUE = { step: 800_000, join: 100_000, block: 800_000, whole: 7_300_000, criticalPath: 2_500_000, appCeiling: 3_000_000 };
const WITHIN = 1_000;

const piece = (): JsonObject => pieceOf({
  [ITEM]: { program: programOf('burn_heavy_at_adr_0096'), step_rate: STEP_RATE, writes: burnWrites, budget: { fuel: 1_000_000 }, parallel: parallelOf(BLOCKS, [['out_at', HEAVY.stride]], [], 1_000_000) },
}, { class: 'showpiece' });
const ceilingAt = (nsPerFuel: number): number => Math.floor(SHOWPIECE_FRAME_CPU_NS * 0.75 / Math.ceil(STEP_RATE / 60) / nsPerFuel);

interface Budget { verdict: unknown; failures: JsonObject[]; item: JsonObject }
function budgetOf(reply: JsonObject, what: string): Budget {
  expect(reply['ok'], `${what} answers: ${brief(reply)}`).toBe(true);
  const report = isObject(reply['report']) && isObject(reply['report']['items']) && isObject(reply['report']['items'][ITEM]) ? reply['report']['items'][ITEM] : {};
  return { verdict: reply['verdict'], failures: (Array.isArray(reply['failures']) ? reply['failures'] : []).filter(isObject), item: report };
}
const heldTo = (budget: Budget, field: 'ceiling' | 'counted', host: string): unknown => (isObject(budget.item[field]) ? budget.item[field][host] : undefined);
function ceilingFailuresProblems(budget: Budget, host: string, ceiling: number, fuel: number, what: string): string[] {
  const out: string[] = [];
  if (budget.verdict !== 'FAIL') out.push(`${what}: logic.budget reads ${brief(budget.verdict)}, not FAIL`);
  const named = budget.failures.filter((f) => f['rule'] === 'ceiling').map((f) => brief([f['item'], f['step'], f['host'], f['ceiling'], f['fuel']]));
  const want = Array.from({ length: STEPS }, (_, k) => brief([ITEM, k, host, ceiling, fuel]));
  if (JSON.stringify(named) !== JSON.stringify(want)) out.push(`${what}: its ceiling failures name ${named.join(' ')}, not each step with the item, the host ${host}, the ceiling ${ceiling} and the fuel ${fuel}: ${want.join(' ')}`);
  return out;
}

describe(`${ID} logic.budget counts a step's critical path in the app and its whole fuel on the web, at ADR 0096's units`, () => {
  it(`${ID} a step of 0.8M fuel, 8 blocks of 0.8M each and a join of 0.1M at ADR 0096's units passes logic.budget in the showpiece class in the app on 4 threads and fails it on the web, naming the host web, the step and the ceiling`, () => {
    for (const [name, got, near] of [['the step', FUEL.step, ISSUE.step], ['the join', FUEL.join, ISSUE.join], ['each block', FUEL.block, ISSUE.block], ['the whole step', FUEL.whole, ISSUE.whole]] as const) {
      expect(Math.abs(got - near), `the program's ${name} burn ${got} fuel at ADR 0096's units, within ${WITHIN} of the issue's ${near}`).toBeLessThanOrEqual(WITHIN);
    }
    const path = criticalPath(FUEL.stepAndJoin, Array.from({ length: BLOCKS }, () => FUEL.block), SHOWPIECE_THREADS_UNDER_WORKER_BUFFERS);
    expect(Math.abs(path - ISSUE.criticalPath), `the critical path on 4 threads is ${path}, within ${WITHIN} of the issue's ${ISSUE.criticalPath}`).toBeLessThanOrEqual(WITHIN);

    const [about, bake, app, both] = logicAnswers([{ call: 'about' }, bakeCall(piece(), STEPS), budgetCall(piece(), STEPS, ['app']), budgetCall(piece(), STEPS, ['app', 'web'])], { verdict: 'worker_buffers' });
    const baked = bakedOf(bake!, 'the step of 0.8M, 8 blocks of 0.8M and a join of 0.1M');
    expect(baked.traps, 'the step doesn\'t trap').toEqual([]);
    const rows = Array.from({ length: STEPS }, (_, k) => baked.rows.get(k)?.[ITEM]);
    expect(rows.map((row) => [row?.fuel, row?.blocks]), 'every step\'s record holds its whole fuel and each block\'s, counted at ADR 0094, 0095 and 0096\'s units').toEqual(rows.map(() => [FUEL.whole, Array.from({ length: BLOCKS }, () => FUEL.block)]));

    const nsPerFuel = isObject(about!['ns_per_fuel']) ? about!['ns_per_fuel'] : {};
    const ceilings = { app: ceilingAt(Number(nsPerFuel['app'])), web: ceilingAt(Number(nsPerFuel['web'])) };
    expect(ceilings.app, 'the showpiece class\'s app step ceiling at 240 Hz is the issue\'s 3M').toBe(ISSUE.appCeiling);
    expect(ceilings.web < FUEL.whole && path <= ceilings.app && ceilings.app < FUEL.whole, `the ceilings ${brief(ceilings)} lie between the critical path ${path} and the whole fuel ${FUEL.whole}, the web's under the whole fuel`).toBe(true);

    const onApp = budgetOf(app!, 'logic.budget on [app] under the worker_buffers verdict');
    expect([onApp.verdict, onApp.failures], `it passes in the app: ${brief(app)}`).toEqual(['PASS', []]);
    expect([heldTo(onApp, 'ceiling', 'app'), heldTo(onApp, 'counted', 'app')], 'the app holds the step\'s critical path on 4 threads to the 3M ceiling').toEqual([ceilings.app, path]);

    const onBoth = budgetOf(both!, 'logic.budget on [app, web] under the worker_buffers verdict');
    expectNoProblems(ceilingFailuresProblems(onBoth, 'web', ceilings.web, FUEL.whole, 'on [app, web]'), 'the web holds the step\'s whole fuel to its ceiling');
    expect(onBoth.failures.filter((f) => f['host'] === 'app'), 'no failure names the host app').toEqual([]);
    expect([heldTo(onBoth, 'counted', 'app'), heldTo(onBoth, 'counted', 'web')], 'what each host counts of the step').toEqual([path, FUEL.whole]);

    const [single] = logicAnswers([budgetCall(piece(), STEPS, ['app'])], { verdict: 'one_instance' });
    const onOne = budgetOf(single!, 'logic.budget on [app] under the one-instance verdict');
    expectNoProblems(ceilingFailuresProblems(onOne, 'app', ceilings.app, FUEL.whole, 'under the one-instance verdict, on [app]'), 'on one logic thread the critical path is the whole step');
  }, TEST_LIMIT_MS);
});
