import { describe, expect, it } from 'vitest';
import { HERO, LOGIC, STEP, TIMEOUT, WORLD, none, useFolders, useShow } from './helpers.ts';
import {
  AIR, AIRBORNE_AT, END, FIRST_PRESS, FLIGHTS, FROM, HOLD, HOPS, QUARTER, RATE_ARRAY, SAVE_STEP, SECOND_PRESS, SLOW_CRITERION, TO,
  childAt, freshRun, judgeLogic, judgePose, judgeRates, judgeWorld, openSave, seconds, slowDoc, writeSave,
} from './slow-helpers.ts';

const bin = useShow();
const folder = useFolders();

function savedInsideASpanAt(rate: number, span: string): void {
  const evidence = folder();
  const document = slowDoc(bin(), evidence, rate);

  const fresh = freshRun(bin(), evidence, document, 'the uninterrupted run');
  const at = (step: number, name: string): number[] => fresh.run.arrays(step, name);
  expect([at(FROM - 1, RATE_ARRAY), at(FROM, RATE_ARRAY), at(SAVE_STEP - 1, RATE_ARRAY), at(TO - 1, RATE_ARRAY), at(TO, RATE_ARRAY)], `the uninterrupted run: ${LOGIC} stores rate ${rate} from step ${FROM} to step ${TO - 1} and 1 outside, so step ${SAVE_STEP} falls inside ${span}`).toEqual([[1], [rate], [rate], [rate], [1]]);
  expect(fresh.child, `the uninterrupted run: child time at step ${SAVE_STEP} is ${seconds(childAt(rate, SAVE_STEP))}, ${FROM} steps at rate 1 and ${SAVE_STEP - FROM} at ${rate}`).toBe(childAt(rate, SAVE_STEP));
  expect(fresh.child, `the uninterrupted run: world ${WORLD} is behind ${LOGIC}'s step ${SAVE_STEP} at the save`).toBeLessThan(SAVE_STEP * STEP);
  expect([at(FIRST_PRESS - 1, HOPS), at(FIRST_PRESS, HOPS), at(SAVE_STEP - 1, HOPS), at(SECOND_PRESS, HOPS)], `the uninterrupted run: ${LOGIC} fires one hop at step ${FIRST_PRESS}, before the save, and the next at step ${SECOND_PRESS}`).toEqual([[0], [1], [1], [2]]);
  expect(at(AIRBORNE_AT, AIR)[0], `the uninterrupted run: ${LOGIC} reads ${HERO} off the ground at step ${AIRBORNE_AT}, after its first hop`).toBeGreaterThan(0);
  expect([at(SAVE_STEP - 1, AIR)[0], at(SAVE_STEP - 1, FLIGHTS)[0]], `the uninterrupted run: ${LOGIC} has read ${HERO} land again, one flight, by step ${SAVE_STEP - 1}`).toEqual([0, 1]);

  const dir = folder();
  writeSave(bin(), evidence, document, dir, `the slowed lab saved at step ${SAVE_STEP}, inside ${span}`);
  const opened = openSave(bin(), evidence, document, dir, `the save opened and played on to step ${END}`);

  none([
    ...judgePose(opened.hero, fresh.hero),
    ...judgeWorld(opened.run, fresh.run),
    ...judgeRates(opened.run, fresh.run, rate),
    ...judgeLogic(opened.run, fresh.run),
  ], `the opened run against the uninterrupted run, every step from ${SAVE_STEP}`);
}

describe(`${SLOW_CRITERION} a save taken in a world slowed or held by a logic time remap, with a rate: document character walking, opens and plays on as the uninterrupted run`, () => {
  it(`${SLOW_CRITERION} saved at step ${SAVE_STEP} inside a slow span at 1/4 (steps ${FROM} to ${TO - 1}), the lab's save is made, and opened it plays on with ${HERO}'s pose, ${WORLD}'s step hashes, the rate child time advances at and ${LOGIC}'s step hashes equal to the uninterrupted run's at every step to ${END}`, () => {
    savedInsideASpanAt(QUARTER, 'the slow span at 1/4');
  }, TIMEOUT);

  it(`${SLOW_CRITERION} saved at step ${SAVE_STEP} during a hold at rate 0 (steps ${FROM} to ${TO - 1}), the lab's save is made, and opened it plays on with ${HERO}'s pose, ${WORLD}'s step hashes, the rate child time advances at and ${LOGIC}'s step hashes equal to the uninterrupted run's at every step to ${END}`, () => {
    savedInsideASpanAt(HOLD, 'the hold at rate 0');
  }, TIMEOUT);
});
