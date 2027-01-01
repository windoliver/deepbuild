import { afterAll, describe, expect, it } from 'vitest';
import {
  CLEAN, CRITERIA, TIMEOUT, answerFailures, cleanup, patchedWithEachWriteFailing, recordedPatch, reopenFailures, reopenedAfterEachCut, savedFirstRevision, syncsBeforeTheReply, useShows,
  type Patched, type Refused, type Saved,
} from './helpers.ts';

const shows = useShows([CLEAN]);
afterAll(cleanup, TIMEOUT);

let recording: Promise<{ saved: Saved; patched: Patched }> | undefined;
let failing: Promise<Refused[]> | undefined;
const recorded = (): Promise<{ saved: Saved; patched: Patched }> => (recording ??= (async () => {
  shows.bin(CLEAN);
  const saved = await savedFirstRevision();
  return { saved, patched: await recordedPatch(saved) };
})());
const eachWriteFailing = (): Promise<Refused[]> => (failing ??= recorded().then(({ saved, patched }) => patchedWithEachWriteFailing(saved, patched)));

describe('a hub that saves revision 2 of closure.scene, which adds an asset, a material map and a pack version', () => {
  it(`${CRITERIA.crash} after a power cut at each write, and with the last unsynced write torn, the hub opens revision 2 with its 19 entries whole or revision 1 with its 16`, async () => {
    const { saved, patched } = await recorded();
    const { current, failures } = await reopenedAfterEachCut(saved, patched);
    expect(failures).toEqual([]);
    expect(Object.keys(current).sort(), 'the cuts reach both sides of the commit').toEqual(['1', '2']);
  }, TIMEOUT);

  it(`${CRITERIA.crash} with the Nth write failing, for each N, the hub opens revision 2 with its 19 entries whole or revision 1 with its 16`, async () => {
    expect(reopenFailures(await eachWriteFailing())).toEqual([]);
  }, TIMEOUT);

  it(`${CRITERIA.answer} a patch whose stored document, listing or added asset failed to be written is never answered applied or presented, and has no doc.patched event`, async () => {
    expect(answerFailures(await eachWriteFailing())).toEqual([]);
  }, TIMEOUT);

  it(`${CRITERIA.answer} no sync runs between a patch's arrival and its reply`, async () => {
    expect(syncsBeforeTheReply((await recorded()).patched)).toEqual([]);
  }, TIMEOUT);
});
