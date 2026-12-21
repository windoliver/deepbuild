import { describe, expect, it } from 'vitest';
import {
  CRITERION, END, FIRST_PRESS, FLIGHTS, LAUNCHES, LOGIC, SAVE_STEP, SECOND_PRESS, TIMEOUT, WORLD,
  freshRun, judge, labDoc, none, openSave, useFolders, useShow, writeSave,
} from './helpers.ts';

const bin = useShow();
const folder = useFolders();

describe(`${CRITERION} opening a save replays the world inputs logic fires on the viewer's track`, () => {
  it(`${CRITERION} a lab whose logic fires a launch of its character at steps ${FIRST_PRESS} and ${SECOND_PRESS} and reads its grounded reading back, saved at step ${SAVE_STEP} and opened, plays on with ${WORLD}'s and ${LOGIC}'s step hashes equal to the uninterrupted run's at every step to ${END}`, () => {
    const evidence = folder();
    const document = labDoc(bin(), evidence);

    const fresh = freshRun(bin(), evidence, document, 'the uninterrupted run');
    expect([fresh.arrays(FIRST_PRESS - 1, LAUNCHES), fresh.arrays(FIRST_PRESS, LAUNCHES)], `the uninterrupted run: ${LOGIC} fires its first launch at step ${FIRST_PRESS}`).toEqual([[0], [1]]);
    expect([fresh.arrays(SAVE_STEP - 1, LAUNCHES), fresh.arrays(SECOND_PRESS - 1, LAUNCHES), fresh.arrays(SECOND_PRESS, LAUNCHES)], `the uninterrupted run: one launch before the save at step ${SAVE_STEP}, the second at step ${SECOND_PRESS}`).toEqual([[1], [1], [2]]);
    expect(fresh.arrays(SAVE_STEP - 1, FLIGHTS), `the uninterrupted run: ${LOGIC} reads the character leave the ground and land again after the first launch, before the save`).toEqual([1]);
    expect(fresh.arrays(END - 1, FLIGHTS), `the uninterrupted run: and again after the second launch, by step ${END - 1}`).toEqual([2]);

    const saved = writeSave(bin(), evidence, document, folder(), `the lab saved at step ${SAVE_STEP}`);
    const opened = openSave(bin(), evidence, document, saved.dir, `the save opened and played on to step ${END}`);

    none(judge(opened.run, fresh), `the opened run against the uninterrupted run, every step from ${SAVE_STEP}`);
  }, TIMEOUT);
});
