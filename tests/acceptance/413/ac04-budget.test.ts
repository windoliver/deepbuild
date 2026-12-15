import { describe, expect, it } from 'vitest';
import { LIST_BRAIN, listDoc, uiPack, writePackFolder } from './widgets.ts';
import {
  AC, DOC, Script, TIMEOUT, binOf, failsNaming, isObject, logicOf, none, num, prebuild, presented, runShow, scenario, show, useTemp,
  type JsonObject, type LogicRun,
} from './helpers.ts';

prebuild('deep-show');
const temp = useTemp();
const D = DOC(4);
const METERING: JsonObject = { readings: [{ fingerprint: { model: 'Mac17,10' }, ns_per_fuel: { app: 1, web: 1.5 }, fixed: { per_item_ns: 1689.5 } }] };
const FUEL_BUDGET = 10_000_000;
const BURN_STEP = 30;
const STEPS = 40;
const PROBE = 200_000;

function played(burnAt30: number, burnAt31: number, more: JsonObject, what: string, planted?: string): { run: LogicRun; ceiling: number | null } {
  const s = new Script();
  const table = s.ceilings();
  const shown = s.present(D, listDoc());
  const ran = s.logic(D, STEPS, more);
  const pack = uiPack({ list: { clamp: true, burnAt30, burnAt31 } });
  const r = runShow(binOf('deep-show'), scenario(temp(), [D], writePackFolder(temp(), pack), s.calls, planted), what, METERING);
  presented(r[shown]!, `${what}: the list document`);
  const rates = isObject(r[table]!['step_ceilings']) ? r[table]!['step_ceilings'] : {};
  const figure = isObject(rates['60']) && isObject(rates['60']['figure']) ? rates['60']['figure'] : {};
  return { run: logicOf(r[ran]!, `${what}: the logic run`), ceiling: typeof figure['app'] === 'number' ? figure['app'] : null };
}
const fuelAt = (run: LogicRun, k: number): number => num(run.steps.find((x) => x.step === k)?.fuel[LIST_BRAIN], `${LIST_BRAIN}'s fuel at step ${k}`);

let burn: { ceiling: number; iterations: number } | null = null;
function heavyBurn(): { ceiling: number; iterations: number } {
  if (burn) return burn;
  const probe = played(PROBE, 2 * PROBE, {}, 'the probe list, burning at steps 30 and 31');
  expect(probe.ceiling, `deep_kinds' step_ceilings gives the figure class's 60 Hz app ceiling: ${show(probe.ceiling)}`).not.toBeNull();
  const c = probe.ceiling!;
  expect(1.5 * c < FUEL_BUDGET, `a step of 1.5 times the ceiling ${c} fits under the program's fuel budget of ${FUEL_BUDGET}`).toBe(true);
  const per = (fuelAt(probe.run, BURN_STEP + 1) - fuelAt(probe.run, BURN_STEP)) / PROBE;
  const base = fuelAt(probe.run, BURN_STEP) - PROBE * per;
  burn = { ceiling: c, iterations: Math.round((1.5 * c - base) / per) };
  return burn;
}

function judgeHeavy(planted?: string): string[] {
  const { ceiling, iterations } = heavyBurn();
  const heavy = played(iterations, 0, { check: 'logic.budget' }, 'the heavy list', planted);
  const failures: string[] = [];
  const spent = fuelAt(heavy.run, BURN_STEP);
  if (Math.abs(spent - 1.5 * ceiling) > 0.01 * ceiling) failures.push(`step ${BURN_STEP} spends ${spent}, not 1.5 times the ceiling ${ceiling}`);
  if (spent >= FUEL_BUDGET) failures.push(`step ${BURN_STEP} spends ${spent}, not under the fuel budget ${FUEL_BUDGET}`);
  const check = heavy.run.check;
  const named = Array.isArray(check?.['failures']) ? check['failures'].filter(isObject).filter((f) => f['item'] === LIST_BRAIN && f['step'] === BURN_STEP) : [];
  if (check?.['verdict'] !== 'FAIL' || named.length === 0) {
    failures.push(`logic.budget reads ${show(check?.['verdict'] ?? null)} with no failure naming ${LIST_BRAIN} and step ${BURN_STEP}: ${show(check, 2000)}`);
  }
  return failures;
}

describe(`${AC[4]} a widget's program counts in the frame's logic budget`, () => {
  it(`${AC[4]} the planted ui.list whose step 30 spends 1.5 times the figure class's 60 Hz app ceiling, under its fuel budget, fails logic.budget naming list1.brain and step 30`, () => {
    none(judgeHeavy(), 'the heavy list');
  }, TIMEOUT);

  it(`${AC[4]} planted budget_skips_derived_logic leaves the widget's program out of logic.budget, so nothing names list1.brain and the criterion fails`, () => {
    const failures = judgeHeavy('budget_skips_derived_logic');
    failsNaming(failures, [/no failure naming list1\.brain and step 30/], 'the heavy list under budget_skips_derived_logic');
  }, TIMEOUT);
});
