import { describe, expect, it } from 'vitest';
import { CLEAN, ID, PLANTS, TIMEOUT, TRUSTS_KEY, restartFailures, restartKit, useEvidence, useShows } from './helpers.ts';

const shows = useShows([CLEAN, TRUSTS_KEY]);
const evidence = useEvidence();

describe(`${ID} entries read after a restart equal a clean rebuild, and a planted entry from another build or cut short is removed and rebuilt`, () => {
  it(`${ID} the kit restarts the app between 20 seeded patch sequences on a bake and a logic item's world pages, every entry read after equals a clean rebuild, and both planted entries are removed and rebuilt, naming the entry`, () => {
    const { report, store } = restartKit(shows.bin(CLEAN), evidence());
    expect(restartFailures(report, store)).toEqual([]);
  }, TIMEOUT);

  it(`${ID} a reader that trusts the key alone reads each planted entry and fails`, () => {
    const { report, store } = restartKit(shows.bin(TRUSTS_KEY), evidence());
    const failures = restartFailures(report, store);
    for (const how of PLANTS) {
      expect(failures.some((f) => f.includes(`planted:${how}`) && f.includes('read the planted entry')), `a failure naming the planted:${how} entry as read; the failures are ${JSON.stringify(failures).slice(0, 3000)}`).toBe(true);
    }
  }, TIMEOUT);
});
