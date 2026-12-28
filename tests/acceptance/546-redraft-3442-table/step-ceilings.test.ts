import { describe, expect, it } from 'vitest';
import {
  CRITERION, FRAME_CPU_MS, FUEL_CAP, HOSTS, RATES, budgetCall, bakeCall, budgetProblems, ceilingFailuresOf, deepKindsAnswers, expectFirstProblemNaming,
  expectNoProblems, logicAnswers, nsPerFuelOf, prebuild, published, rampPiece, rampProgram, stepFuelsOf, tableOf, tableProblems, type Host, type Table,
} from './helpers.ts';

prebuild();
const TEST_LIMIT_MS = 20 * 60_000;
const STEPS = 24;
const STEP_CEILINGS = { call: 'deep_kinds', op: 'step_ceilings' };
const PLANTED_CAP_TABLE = 'step_ceilings_publish_fuel_cap';

interface Case { what: string; cls: string; hz: number; pipelined: boolean; on: readonly Host[]; firstFuel: number; lastFuel: number }
const CASES: readonly Case[] = [
  { what: 'a data view item at 60 Hz', cls: 'data_view', hz: 60, pipelined: false, on: ['app', 'web'], firstFuel: 2_400_000, lastFuel: 8_400_000 },
  { what: 'a pipelined data view item at 30 Hz with one linear write', cls: 'data_view', hz: 30, pipelined: true, on: ['web'], firstFuel: 2_400_000, lastFuel: 9_200_000 },
  { what: 'a core view item at 120 Hz', cls: 'core_view', hz: 120, pipelined: false, on: ['app', 'web'], firstFuel: 1_000_000, lastFuel: 4_600_000 },
];

function heldTo(table: Table, c: Case): Partial<Record<Host, number>> {
  const held: Partial<Record<Host, number>> = {};
  for (const host of c.on) {
    const ceiling = published(table, c.hz, c.cls, host);
    expect(Number.isSafeInteger(ceiling), `deep_kinds publishes a whole number of fuel as the ${c.hz} Hz ${c.cls} ceiling on ${host}, got ${String(ceiling)}`).toBe(true);
    held[host] = c.pipelined ? 2 * (ceiling as number) : (ceiling as number);
  }
  return held;
}

describe(`${CRITERION} deep_kinds publishes the logic module's step ceilings, and logic.budget holds each step to them`, () => {
  it(`${CRITERION} deep_kinds returns a step ceiling for every budget class, both hosts and 30, 60 and 120 Hz, each the formula with the measured ns per fuel unit, never above the cap, the web's below the app's, 30 Hz's equal to 60 Hz's and 120 Hz's half of it`, () => {
    const [about] = logicAnswers([{ call: 'about' }]);
    const ns = nsPerFuelOf(about!);
    const [reply] = deepKindsAnswers([STEP_CEILINGS]);
    expectNoProblems(tableProblems(tableOf(reply!), ns), 'deep_kinds\' step ceilings');
  }, TEST_LIMIT_MS);

  it(`${CRITERION} logic.budget fails exactly the steps over the ceiling deep_kinds returns for the piece's class, or over twice it for a pipelined item, naming the step, the host and the ceiling`, () => {
    const [kinds] = deepKindsAnswers([STEP_CEILINGS]);
    const table = tableOf(kinds!);
    const pieces = CASES.map((c) => rampPiece(rampProgram(c.firstFuel, c.lastFuel, STEPS), c.cls, c.hz));
    const replies = logicAnswers(pieces.flatMap((piece, i) => [bakeCall(piece, STEPS), budgetCall(piece, STEPS, CASES[i]!.on)]));
    const problems = CASES.flatMap((c, i) => {
      const fuels = stepFuelsOf(replies[2 * i]!, STEPS, c.what);
      const failures = ceilingFailuresOf(replies[2 * i + 1]!, `logic.budget on ${c.what}`);
      return budgetProblems(fuels, failures, heldTo(table, c), c.what);
    });
    expectNoProblems(problems, 'logic.budget against deep_kinds\' step ceilings');
  }, TEST_LIMIT_MS);

  it(`${CRITERION} a planted table that publishes the fuel budget's cap of 10,000,000 as every ceiling fails, naming the class`, () => {
    const [about] = logicAnswers([{ call: 'about' }]);
    const ns = nsPerFuelOf(about!);
    const [reply] = deepKindsAnswers([STEP_CEILINGS], PLANTED_CAP_TABLE);
    const table = tableOf(reply!);
    const every = RATES.flatMap((hz) => Object.keys(FRAME_CPU_MS).flatMap((cls) => HOSTS.map((host) => published(table, hz, cls, host))));
    expect(every, `the planted table publishes the fuel budget's cap of ${FUEL_CAP} as every ceiling`).toEqual(every.map(() => FUEL_CAP));
    expectFirstProblemNaming(tableProblems(table, ns), 'core_view', `deep-show run --planted ${PLANTED_CAP_TABLE}`);
  }, TEST_LIMIT_MS);
});
