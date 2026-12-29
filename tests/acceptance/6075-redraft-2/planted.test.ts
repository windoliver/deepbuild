import { describe, expect, it } from 'vitest';
import { AC1, PLANT, TIMEOUT, failsNaming, hashFailures, replica } from './helpers.ts';
import { AS_WRITTEN, PRESSES, REORDERED, asWrittenShell, byName, reorderedShell } from './level.ts';

const FIRST = PRESSES.find((p) => AS_WRITTEN.indexOf(p.action) !== REORDERED.indexOf(p.action))!;

describe(`${AC1} a logic module that numbers actions as written fails the comparison`, () => {
  it(`${AC1} planted ${PLANT}: the replica comparison fails naming the first step that differs and the action ${FIRST.action}`, async () => {
    expect([AS_WRITTEN.indexOf(FIRST.action), REORDERED.indexOf(FIRST.action), byName(FIRST.action)], `${FIRST.action} is numbered differently as written in each copy, and by name the same`).toEqual([0, 2, 2]);
    const play = await replica(PLANT);
    const asWritten = await play(asWrittenShell());
    const reordered = await play(reorderedShell());
    const failures = hashFailures(asWritten.rows, reordered.rows);
    failsNaming(failures, [FIRST.action], `planted ${PLANT}`);
    const levelStep = Number(/level step (-?\d+)/.exec(failures[0] ?? '')?.[1]);
    const step = Number(/^step (\d+)/.exec(failures[0] ?? '')?.[1]);
    const row = asWritten.rows.find((r) => r.step === step);
    expect([levelStep >= FIRST.at && levelStep <= FIRST.at + 1, row?.levelStep === levelStep], `planted ${PLANT}: the failure names the step ${FIRST.action} is pressed at (level step ${FIRST.at}, or the one its entry is read at): ${failures[0]}`).toEqual([true, true]);
  }, TIMEOUT);
});
