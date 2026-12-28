import { expect, it } from 'vitest';
import {
  CLASSES, CRITERIA, FRAME_CPU_NS, FUEL_CAP, HOSTS, MAC17_10, RATES, TEST_MS, budgetCall, budgetOf, capProblems, expectNoProblems,
  expectProblemNaming, largestProblems, logicAnswers, prebuild, recordOf, stepCeilings, type Reading, type Table,
} from './helpers.ts';
import { burn, burnParams, pieceOf } from './programs.ts';

prebuild();

const FAST: Reading = { model: 'Mac17,10', app: 0.1, web: 0.1 };

function mergeBaseTable(): Table {
  const out: Table = {};
  for (const rate of RATES) {
    out[String(rate)] = {};
    for (const cls of CLASSES) {
      const cpu = FRAME_CPU_NS[cls];
      const at = (ns: number): number => (cpu === null || cpu === undefined ? FUEL_CAP : Math.floor(cpu * 0.75 / Math.ceil(rate / 60) / ns));
      out[String(rate)]![cls] = { app: at(MAC17_10.app), web: at(MAC17_10.web) };
    }
  }
  return out;
}

it(`${CRITERIA.cap} no entry of step_ceilings is above 10,000,000 for any rate, class and host, from the shipped record or from one whose readings would make it 30,000,000; the merge base's table fails naming its 12,000,000 for a work product in the app at 60 Hz`, () => {
  expectProblemNaming(capProblems(mergeBaseTable()), ['60 Hz work_product app', '12000000'], 'the merge base\'s table, planted');
  const shipped = stepCeilings();
  expectNoProblems(capProblems(shipped.table), 'the step ceilings deep_kinds publishes from the shipped metering record');
  const fast = stepCeilings(recordOf([FAST]));
  expectNoProblems(capProblems(fast.table), 'the step ceilings deep_kinds publishes from a record of 0.1 ns per fuel unit on each host');
  expectNoProblems(largestProblems(fast.table, [FAST]), 'the step ceilings from a record of 0.1 ns per fuel unit: each the formula, held to the cap');
  expect(fast.table['60']?.['work_product']?.['app'], 'a work product in the app at 60 Hz, whose formula gives 30,000,000 at 0.1 ns per fuel unit, is held to the cap').toBe(FUEL_CAP);
}, TEST_MS);

it(`${CRITERIA.cap} no item is held to more than 10,000,000: a work product's item stepping at 30 Hz runs pipelined, and logic.budget holds it to at most the cap on each host, from the shipped record and from the 0.1 ns one`, () => {
  const piece = pieceOf({ slow: { program: burn([10, 10]), params: burnParams(30) } }, { seed: 3442, class: 'work_product' });
  for (const [record, said] of [[undefined, 'the shipped record'], [recordOf([FAST]), 'a record of 0.1 ns per fuel unit']] as const) {
    const [reply] = logicAnswers([budgetCall(piece, 2, [...HOSTS])], record);
    const b = budgetOf(reply!, `logic.budget of the 30 Hz work product under ${said}`);
    const row = b.items['slow'];
    expect(row?.pipelined, `logic.budget's report says the 30 Hz item runs pipelined, under ${said}: ${JSON.stringify(b.raw['report']).slice(0, 600)}`).toBe(true);
    const problems = HOSTS.flatMap((host) => {
      const held = row?.ceiling[host];
      if (typeof held !== 'number') return [`${host}: the report names no ceiling the item is held to (${String(held)})`];
      return held > FUEL_CAP ? [`${host}: the pipelined item is held to ${held}, above the fuel budget's cap of ${FUEL_CAP}`] : [];
    });
    expectNoProblems(problems, `what logic.budget holds the pipelined item to, under ${said}`);
  }
}, TEST_MS);
