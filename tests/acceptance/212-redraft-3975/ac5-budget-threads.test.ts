import { availableParallelism } from 'node:os';
import { describe, expect, it } from 'vitest';
import {
  VERDICTS, bakeCall, bakedOf, brief, budgetCall, criticalPath, expectNoProblems, expectProblemsNaming, isObject, logicAnswers, logicDebug, parallelOf, pieceOf,
  prebuild, showAnswers, showDebug, storedVerdict, titlePrefix, type JsonObject, type Startup, type Verdict,
} from './helpers.ts';
import { BURNS, blockFuel, burnWrites, programOf, stepOrJoinFuel } from '../212/programs.ts';

prebuild(logicDebug);
prebuild(showDebug);
const ID = titlePrefix(5);
const TEST_LIMIT_MS = 10 * 60_000;
const ITEM = 'crowd';
const STEPS = 4;
const BLOCKS = 8;
const STEP_RATE = 240;
const SHOWPIECE_FRAME_CPU_NS = 4_000_000;
const SHOWPIECE_THREADS_UNDER_WORKER_BUFFERS = 4;
const FUEL = {
  stepAndJoin: stepOrJoinFuel(BURNS.heavy.stepTurns) + stepOrJoinFuel(BURNS.heavy.joinTurns),
  block: blockFuel(BURNS.heavy),
  whole: stepOrJoinFuel(BURNS.heavy.stepTurns) + stepOrJoinFuel(BURNS.heavy.joinTurns) + BLOCKS * blockFuel(BURNS.heavy),
};
const NEAR = { stepAndJoin: 900_000, block: 800_000, whole: 7_300_000, criticalPath: 2_500_000, appCeiling: 3_000_000 };
const WITHIN = 1_000;

const piece = pieceOf({
  [ITEM]: { program: programOf('burn_heavy'), step_rate: STEP_RATE, writes: burnWrites, budget: { fuel: 1_000_000 }, parallel: parallelOf(BLOCKS, [['out_at', BURNS.heavy.stride]], [], 1_000_000) },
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

const CLASSES_THE_ISSUE_NAMES = ['figure', 'work_product', 'showpiece', 'export'];
const THREADS: Record<Verdict, Record<string, number>> = {
  worker_buffers: { figure: 1, work_product: 2, showpiece: 4, export: 4 },
  one_instance: { figure: 1, work_product: 1, showpiece: 1, export: 1 },
};
function tableProblems(reply: JsonObject, verdict: Verdict, what: string): string[] {
  const table = isObject(reply['logic_threads']) ? reply['logic_threads'] : null;
  if (!table) return [`${what}: deep_kinds returns no logic_threads: ${brief(reply)}`];
  const out: string[] = [];
  if (reply['verdict'] !== verdict) out.push(`${what}: the table says it is published under the verdict ${brief(reply['verdict'] ?? null)}, not ${verdict}`);
  for (const name of CLASSES_THE_ISSUE_NAMES) if (table[name] !== THREADS[verdict][name]) out.push(`${what}: ${name} reads ${brief(table[name] ?? null)} logic threads, not ${THREADS[verdict][name]} under the ${verdict} verdict`);
  for (const [name, threads] of Object.entries(table)) {
    if (verdict === 'one_instance' && threads !== 1) out.push(`${what}: ${name} reads ${brief(threads)} logic threads, not 1 under the one_instance verdict`);
    if (!(Number.isSafeInteger(threads) && (threads as number) >= 1)) out.push(`${what}: ${name} reads ${brief(threads)}, not a whole number of logic threads from 1`);
  }
  return [...new Set(out)];
}
const threadsTable = (startup: Startup): JsonObject => showAnswers([{ call: 'deep_kinds', op: 'logic_threads' }], startup)[0]!;

describe(`${ID} logic.budget counts a step's critical path in the app and its whole fuel on the web, and deep_kinds publishes each class's logic threads`, () => {
  it(`${ID} a step of 0.8M fuel, 8 blocks of 0.8M each and a join of 0.1M passes logic.budget in the showpiece class in the app on 4 threads and fails it on the web, naming the host web, the step and the ceiling`, () => {
    const [about, bake, app, both] = logicAnswers([{ call: 'about' }, bakeCall(piece, STEPS), budgetCall(piece, STEPS, ['app']), budgetCall(piece, STEPS, ['app', 'web'])], { verdict: 'worker_buffers' });
    const baked = bakedOf(bake!, 'the step of 0.8M, 8 blocks of 0.8M and a join of 0.1M');
    expect(baked.traps, 'the step doesn\'t trap').toEqual([]);
    for (const [name, got, near] of [['step and join', FUEL.stepAndJoin, NEAR.stepAndJoin], ['each block', FUEL.block, NEAR.block], ['the whole step', FUEL.whole, NEAR.whole]] as const) {
      expect(Math.abs(got - near), `the program's ${name} burn ${got} fuel, within ${WITHIN} of the issue's ${near}`).toBeLessThanOrEqual(WITHIN);
    }
    const path = criticalPath(FUEL.stepAndJoin, Array.from({ length: BLOCKS }, () => FUEL.block), SHOWPIECE_THREADS_UNDER_WORKER_BUFFERS);
    expect(Math.abs(path - NEAR.criticalPath), `the critical path on 4 threads is ${path}, within ${WITHIN} of the issue's ${NEAR.criticalPath}`).toBeLessThanOrEqual(WITHIN);
    const rows = Array.from({ length: STEPS }, (_, k) => baked.rows.get(k)?.[ITEM]);
    expect(rows.map((row) => [row?.fuel, row?.blocks]), 'every step\'s record holds its whole fuel and each block\'s').toEqual(rows.map(() => [FUEL.whole, Array.from({ length: BLOCKS }, () => FUEL.block)]));

    const nsPerFuel = isObject(about!['ns_per_fuel']) ? about!['ns_per_fuel'] : {};
    const ceilings = { app: ceilingAt(Number(nsPerFuel['app'])), web: ceilingAt(Number(nsPerFuel['web'])) };
    expect(ceilings.app, 'the showpiece class\'s app step ceiling at 240 Hz is the issue\'s 3M').toBe(NEAR.appCeiling);
    expect(ceilings.web < FUEL.whole && path <= ceilings.app && ceilings.app < FUEL.whole, `the ceilings ${brief(ceilings)} lie between the critical path ${path} and the whole fuel ${FUEL.whole}, the web's under the whole fuel`).toBe(true);

    const onApp = budgetOf(app!, 'logic.budget on [app] under the worker_buffers verdict');
    expect([onApp.verdict, onApp.failures], `it passes in the app: ${brief(app)}`).toEqual(['PASS', []]);
    expect([heldTo(onApp, 'ceiling', 'app'), heldTo(onApp, 'counted', 'app')], 'the app holds the step\'s critical path on 4 threads to the 3M ceiling').toEqual([ceilings.app, path]);

    const onBoth = budgetOf(both!, 'logic.budget on [app, web] under the worker_buffers verdict');
    expectNoProblems(ceilingFailuresProblems(onBoth, 'web', ceilings.web, FUEL.whole, 'on [app, web]'), 'the web holds the step\'s whole fuel to its ceiling');
    expect(onBoth.failures.filter((f) => f['host'] === 'app'), 'no failure names the host app').toEqual([]);
    expect([heldTo(onBoth, 'counted', 'app'), heldTo(onBoth, 'counted', 'web')], 'what each host counts of the step').toEqual([path, FUEL.whole]);

    const [single] = logicAnswers([budgetCall(piece, STEPS, ['app'])], { verdict: 'one_instance' });
    const onOne = budgetOf(single!, 'logic.budget on [app] under the one-instance verdict');
    expectNoProblems(ceilingFailuresProblems(onOne, 'app', ceilings.app, FUEL.whole, 'under the one-instance verdict, on [app]'), 'on one logic thread the critical path is the whole step');
  }, TEST_LIMIT_MS);

  it(`${ID} deep_kinds returns 1, 2, 4 and 4 logic threads for figure, work product, showpiece and export under the worker_buffers verdict, or 1 for all under the other`, async () => {
    const stored = await storedVerdict();
    expectNoProblems([
      ...VERDICTS.flatMap((verdict) => tableProblems(threadsTable({ verdict }), verdict, `deep-show run --verdict ${verdict}`)),
      ...tableProblems(threadsTable({}), stored, 'deep-show run, under the verdict the benchmark stored'),
    ], 'deep_kinds\' logic threads');
  }, TEST_LIMIT_MS);

  it(`${ID} a planted table that publishes the machine's core count fails, naming the class`, () => {
    for (const verdict of VERDICTS) {
      const reply = threadsTable({ verdict, planted: 'logic_threads_publish_core_count' });
      const table = isObject(reply['logic_threads']) ? reply['logic_threads'] : {};
      expect(CLASSES_THE_ISSUE_NAMES.map((name) => table[name]), `the planted table publishes this machine's ${availableParallelism()} cores for every class: ${brief(reply)}`).toEqual(CLASSES_THE_ISSUE_NAMES.map(() => availableParallelism()));
      expectProblemsNaming(tableProblems(reply, verdict, 'logic_threads_publish_core_count'), [availableParallelism() === 1 ? 'work_product' : 'figure'], `logic_threads_publish_core_count under ${verdict}`);
    }
  }, TEST_LIMIT_MS);
});
