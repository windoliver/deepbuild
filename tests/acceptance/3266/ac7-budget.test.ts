import { describe, expect, it } from 'vitest';
import { BUDGET, band, budgetDoc, budgetIds, moves, of } from './fixtures.ts';
import {
  TIMEOUT, claimId, claimOf, docId, inconclusive, judgeLimit, load, motion, none, presented, releaseBin, reqId, run, scenarioOf,
  show, showBin, useFolders, verdict,
} from './helpers.ts';
import { brief, heldFailures, rowOf, timingOf } from './judges.ts';

const ID = 'AC7 #3266.04c06af1';
const folder = useFolders();
const [DOC, CLAIM, REQ] = [docId(1), claimId(1), reqId(1)];
const READINGS = budgetIds().map((id) => of(id, moves('right', band(BUDGET.by, 1e-3))));
const claims = { [CLAIM]: claimOf(DOC, [{ id: REQ, check: motion(budgetIds()[0]!, ['0s', `${BUDGET.span}s`], READINGS) }]) };
const RUNS = 5;
const WHAT = `${BUDGET.readings} readings over a ${BUDGET.span} s film`;

function reading(binary: string): number {
  const [shown, judged] = run(binary, scenarioOf(folder(), [DOC], claims, [show(DOC, budgetDoc()), verdict(CLAIM)]));
  presented(shown!, `the ${BUDGET.span} s film`);
  const row = rowOf(judged!, REQ);
  none(heldFailures(row, BUDGET.readings, WHAT), `${WHAT} read, each one held`);
  const ms = timingOf(row, 'check_ms');
  expect(ms, `the row reports its own time, timing.check_ms: ${brief(row?.raw['timing'] ?? null)}`).not.toBeNull();
  return ms!;
}

describe(`${ID} film.motion's budget on the reference Mac`, () => {
  it(`${ID} 64 readings over a 60 s film read in under 20 ms, on the reference Mac`, async () => {
    expect(READINGS.length, 'the check reads 64 readings').toBe(BUDGET.readings);
    reading(showBin());
    const now = (): { start: number; end: number }[] => Array.from({ length: RUNS }, () => ({ start: load(), end: load() }));
    const gate = await judgeLimit(BUDGET.ms, Array.from({ length: RUNS }, () => 0), now());
    if (gate['status'] !== 'PASS') inconclusive(`the timing: this machine can't judge it now: ${String(gate['reason'])}`);

    const built = releaseBin(folder());
    expect(built.error, 'deep-show builds in release').toBe('');
    reading(built.bin);
    const times: number[] = [];
    const loads: { start: number; end: number }[] = [];
    for (let k = 0; k < RUNS; k++) {
      const start = load();
      times.push(reading(built.bin));
      loads.push({ start, end: load() });
    }
    const judged = await judgeLimit(BUDGET.ms, times, loads);
    console.log(`${ID} ${WHAT}, check_ms per run: ${times.map((x) => x.toFixed(3)).join(', ')} → ${String(judged['status'])}`);
    expect(judged['status'], `${WHAT} against ${BUDGET.ms} ms: ${JSON.stringify(judged)}`).not.toBe('FAIL');
    if (judged['status'] !== 'PASS') inconclusive(`${WHAT}: ${JSON.stringify(judged)}`);
  }, 4 * TIMEOUT);
});
