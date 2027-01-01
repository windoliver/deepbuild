import { afterAll, describe, expect, it, type TestContext } from 'vitest';
import {
  CLEAN, CRITERIA, TIMEOUT, blobsNotSyncedBeforeTheRecord, builtMacShim, cleanup, recordedPatch, savedFirstRevision, syncsBeforeTheReply, useShows, type Patched, type Saved,
} from './helpers.ts';

const shows = useShows([CLEAN]);
afterAll(cleanup, TIMEOUT);

let recording: Promise<{ saved: Saved; patched: Patched }> | undefined;
const recorded = (): Promise<{ saved: Saved; patched: Patched }> => (recording ??= (async () => {
  shows.bin(CLEAN);
  const saved = await savedFirstRevision(builtMacShim);
  return { saved, patched: await recordedPatch(saved) };
})());

const onlyOnAMac = (context: TestContext): void => {
  if (process.platform !== 'darwin') context.skip(`INCONCLUSIVE: only macOS has F_FULLFSYNC, and this is ${process.platform}`);
};

describe('the syncs of a hub on a Mac that saves revision 2 of closure.scene', () => {
  it(`${CRITERIA.answer} on a Mac, no sync of any kind runs between a patch's arrival and its reply`, async (context) => {
    onlyOnAMac(context);
    expect(syncsBeforeTheReply((await recorded()).patched)).toEqual([]);
  }, TIMEOUT);

  it(`${CRITERIA.crash} on a Mac, F_FULLFSYNC reaches each blob revision 2 adds, and its folder, before the record's sync that makes revision 2 durable`, async (context) => {
    onlyOnAMac(context);
    const { saved, patched } = await recorded();
    expect(blobsNotSyncedBeforeTheRecord(saved, patched)).toEqual([]);
  }, TIMEOUT);
});
