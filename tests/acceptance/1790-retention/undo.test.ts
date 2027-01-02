import { describe, expect, it } from 'vitest';
import { show } from '../138/helpers.ts';
import { t26 } from '../1721/helpers.ts';
import { installStubMesh, sceneAndItsSwap, stubRunsStarted } from '../1790-reply/hub.ts';
import { TIMEOUT, useShows } from '../579/helpers.ts';
import { secondRevision, withItsPacks } from './fixture.ts';
import { currentHash, entriesListed, isKept, recordedHash, runRetention31DaysOn, showRevision, swapTheMap, undoPatch, useSeededHub } from './hub.ts';

const CLEAN = ['full'];
const shows = useShows([CLEAN]);
const openHub = useSeededHub();

describe('the map only revision 2 lists, one undo away', () => {
  it('#1790.f211f101 after the 31-day pass the map a third patch replaced is still in the store, and the undo gives revision 2\'s hash with 0 job runs and 0 fetches', async () => {
    shows.bin(CLEAN);
    const { world, store, seeded, fetches } = await openHub();
    await installStubMesh(world);
    const installed = await stubRunsStarted(world);
    const first = withItsPacks((await sceneAndItsSwap(world)).document);
    const made = await stubRunsStarted(world) - installed;
    const doc = t26.ulid();
    const oldMap = seeded.added.map;
    const listings = [await showRevision(world, doc, first, 1), await showRevision(world, doc, secondRevision(first, seeded.added), 2)];
    expect(listings.map((listing) => entriesListed(store, listing).some((e) => e.sha256 === oldMap)), 'of revisions 1 and 2, only revision 2 lists the old map').toEqual([false, true]);
    const patch = await swapTheMap(world, doc, 2, seeded.replacementMap);
    const secondHash = await recordedHash(world, doc, 2);
    expect(await currentHash(world, doc), 'the third patch changes the revision\'s hash').not.toBe(secondHash);

    await runRetention31DaysOn(world);
    expect(isKept(store, oldMap) ? [] : [`the retention pass removed the map ${oldMap}, which revision 2 of document ${doc} lists, one undo away`]).toEqual([]);

    const before = { jobRuns: await stubRunsStarted(world), fetches: fetches() };
    const undone = await undoPatch(world, doc, patch);
    expect(undone['outcome'], `the undo of the third patch is applied: ${show(undone, 3000)}`).toBe('applied');
    expect({
      hash: await currentHash(world, doc), made, jobRuns: await stubRunsStarted(world) - before.jobRuns, fetches: fetches() - before.fetches,
    }, 'what the undo gives, and what it ran and fetched').toEqual({ hash: secondHash, made: 1, jobRuns: 0, fetches: 0 });
  }, TIMEOUT);
});
