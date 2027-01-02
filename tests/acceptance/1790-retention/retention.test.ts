import { describe, expect, it } from 'vitest';
import { DOC } from '../1790/fixture.ts';
import { TIMEOUT, useShows } from '../579/helpers.ts';
import { secondRevision } from './fixture.ts';
import { entriesListed, isKept, readsBackWhole, runRetention31DaysOn, showRevision, useSeededHub } from './hub.ts';
import { failuresAfterUninstallingShelf } from './sweep.ts';

const CLEAN = ['full'];
const shows = useShows([CLEAN]);
const openHub = useSeededHub();

describe('what 31 days and an uninstall leave of revision 2', () => {
  it('#1790.dee13976 31 days past the last write and with shelf@1.2.0 uninstalled, the retention pass and the pack store\'s sweep keep all 19 entries of revision 2 and remove the 3 blobs nothing names', async () => {
    const bin = shows.bin(CLEAN);
    const { world, store, seeded } = await openHub();
    const first = seeded.scene.document;
    const second = secondRevision(first, seeded.added);
    await showRevision(world, DOC, first, 1);
    const listing = await showRevision(world, DOC, second, 2);
    const entries = entriesListed(store, listing);
    expect(entries.length, 'revision 2 lists 19 entries').toBe(19);

    await runRetention31DaysOn(world);
    const lost = entries.filter((e) => e.role !== 'pack' && !readsBackWhole(store, e.sha256));
    const left = seeded.scene.unnamed.filter((sha) => isKept(store, sha));
    expect([
      ...lost.map((e) => `the retention pass removed the ${e.role} ${e.sha256} (${e.name}), which revision 2 of document ${DOC} lists`),
      ...left.map((sha) => `the retention pass kept ${sha}, which nothing names`),
    ]).toEqual([]);

    expect(failuresAfterUninstallingShelf(bin, { store, packs: seeded.packs, jobs: seeded.scene.jobs, doc: DOC, revisions: [first, second], listing })).toEqual([]);
  }, TIMEOUT);
});
