import { afterAll, describe, expect, it } from 'vitest';
import { advanceWithoutUndo, cleanup, ID, MIN, PLANT, undoAtNineSeconds } from './helpers.ts';

afterAll(() => cleanup(), MIN);

let clean: Promise<string[]> | undefined;
const cleanUndo = (): Promise<string[]> => (clean ??= undoAtNineSeconds());

describe(`AC4 ${ID} Answering ask 1 of 3 confirms with the hub, keeps a 10 s Undo (⌘Z) receipt live that rolls back at the hub, then moves on to ask 2`, () => {
  it('AC4 a yes the hub holds on ask 1 of 3: the hub takes it, Undo (⌘Z) is live on ask 1\'s receipt at 1 s and 9 s, and ⌘Z at 9 s sends ask.undo that leaves ask 1 open in the record again', async () => {
    const failures = await cleanUndo();
    expect(failures, failures.join('\n')).toEqual([]);
  }, 30 * MIN);

  it('AC4 a yes the hub holds on ask 1 of 3, not undone: once the receipt\'s 10 s and the hold end the window opens ask 2\'s card', async () => {
    const failures = await advanceWithoutUndo();
    expect(failures, failures.join('\n')).toEqual([]);
  }, 30 * MIN);

  it(`AC4 wrong program: an Undo that clears only the card's receipt and sends the hub nothing (${PLANT}) is caught leaving ask 1 answered`, async () => {
    const before = await cleanUndo();
    expect(before, `the clean run already fails, so the plant can't be told from it: ${before.join('\n')}`).toEqual([]);
    const planted = await undoAtNineSeconds(PLANT);
    expect(planted.filter((f) => /no ask\.undo|still holds the yes/.test(f)), `the planted ${PLANT} Undo wasn't caught: ${planted.join('\n')}`).not.toEqual([]);
  }, 30 * MIN);
});
