import { describe, expect, it } from 'vitest';
import {
  END, HOLD_FROM, HOLD_SAVE, HOLD_TO, HOPS, SLOW_FROM, SLOW_SAVE, SLOW_TO, STEP, TIMEOUT,
  firstPoseDifference, firstWorldDifference, freshOf, openSave, runUninterrupted, savedAt, useFolders, useShow,
  type Uninterrupted,
} from './helpers.ts';

const CRITERION = '#6199.58133b4a';

const bin = useShow();
const folder = useFolders();
let taken: Uninterrupted | undefined;
const uninterrupted = (): Uninterrupted => (taken ??= runUninterrupted(bin(), folder(), folder(), folder()));

function savedAndOpened(slot: number, save: number, dir: (u: Uninterrupted) => string, advance: number, span: string): void {
  const u = uninterrupted();
  savedAt(u, slot, save);
  const fresh = freshOf(u);
  const at = fresh.child.get(save)!;
  expect(fresh.child.get(save + 1)! - at, `the uninterrupted run: step ${save} falls ${span}, so child time advances ${advance} flicks over it`).toBe(advance);
  const opened = openSave(bin(), u, dir(u), slot, `slot ${slot} opened in a fresh process and played on to step ${END}`);
  expect(opened.step, `slot ${slot} opens at step ${save}`).toBe(save);
  expect(firstWorldDifference(opened, fresh, save), `the opened run's world step hash, from step ${save} to ${END - 1}`).toBe('');
  expect(firstPoseDifference(opened, fresh, save), `the opened run's character pose, from step ${save} to ${END - 1}`).toBe('');
}

describe(`${CRITERION} a slowed world saved inside a slow span or a hold plays on as the uninterrupted run, a rate: "document" character walking`, () => {
  it(`${CRITERION} saved at step ${SLOW_SAVE}, inside the slow span at 1/4 from step ${SLOW_FROM} to ${SLOW_TO}, and opened: the world's step hash at the step child time reaches and the walking character's pose equal the uninterrupted run's at every step to ${END - 1}, with launches fired at steps ${HOPS.join(' and ')}`, () => {
    savedAndOpened(1, SLOW_SAVE, (u) => u.slowDir, STEP / 4, 'inside the slow span at 1/4');
  }, TIMEOUT); // deadline: a run that hangs fails the test instead of the lane

  it(`${CRITERION} saved at step ${HOLD_SAVE}, during the hold at rate 0 from step ${HOLD_FROM} to ${HOLD_TO}, and opened: the world's step hash at the step child time reaches and the walking character's pose equal the uninterrupted run's at every step to ${END - 1}, with a launch fired at step ${HOPS[1]}`, () => {
    savedAndOpened(2, HOLD_SAVE, (u) => u.holdDir, 0, 'during the hold at rate 0');
  }, TIMEOUT); // deadline: a run that hangs fails the test instead of the lane
});
