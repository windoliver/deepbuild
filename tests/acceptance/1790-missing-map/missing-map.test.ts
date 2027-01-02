import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CLEAN, MISSING_MAP, READING_THE_WEARER, TIMEOUT, TOUCHING_THE_WEARER, besideSoftwareAdapter, blocked, closureFailures, completedFailures, deleteMap, loadFailures, noFileFailures,
  notBlocked, openInFreshProcess, readingFieldsAlone, restoreMap, useEvidence, useShows, worldIn,
} from './helpers.ts';

const shows = useShows([CLEAN]);
const evidence = useEvidence();

describe(`${MISSING_MAP} a document whose material map is gone from the store`, () => {
  it(`${MISSING_MAP} with the map deleted the load reports asset_missing at the material's maps path naming the hash, each check that needs the map is BLOCKED and an export writes 0 files, and with the bytes restored the export completes`, () => {
    const bin = besideSoftwareAdapter(shows.bin(CLEAN));
    const world = worldIn(join(evidence(), 'scene'));

    const whole = openInFreshProcess(bin, world, 'whole', READING_THE_WEARER);
    expect(whole.shown['outcome'], `with its map in the store the document is presented: ${JSON.stringify(whole.shown).slice(0, 2000)}`).toBe('presented');
    expect([...blocked(whole, READING_THE_WEARER), ...completedFailures(whole)], 'with its map in the store no check is BLOCKED and the export completes').toEqual([]);

    deleteMap(world);
    const fieldsAlone = readingFieldsAlone(whole.revision);
    const missing = openInFreshProcess(bin, world, 'missing', [...TOUCHING_THE_WEARER, ...fieldsAlone]);
    expect([
      ...loadFailures(missing, world),
      ...notBlocked(missing, TOUCHING_THE_WEARER),
      ...closureFailures(missing, world),
      ...blocked(missing, fieldsAlone),
      ...noFileFailures(missing, world),
    ], 'with its map deleted from the store').toEqual([]);

    restoreMap(world);
    expect(completedFailures(openInFreshProcess(bin, world, 'restored', READING_THE_WEARER)), 'with the map\'s bytes restored').toEqual([]);
  }, TIMEOUT);
});
