import { afterAll, describe, expect, it } from 'vitest';
import { FEATURES } from '../../../packages/hub/src/wire.ts';
import { appBinary, BUILD_MS, hubNeeds, NAMED, removeTemps, shown } from './helpers.ts';

afterAll(removeTemps);

describe('#1846 scope: NEEDS and FEATURES list every hub method the app calls', () => {
  it('#1846 scope: deep-app --hub-needs lists each method the issue names, and the hub\'s FEATURES lists every method --hub-needs prints', async () => {
    const app = await appBinary();
    const { needs, ran } = await hubNeeds(app);
    if (!needs) expect.fail(`#1846 deep-app --hub-needs must print the app's contract and the methods it calls as one JSON line and exit 0: ${shown(ran)}`);
    expect(NAMED.filter((m) => !needs.features.includes(m)), `#1846 NEEDS, as deep-app --hub-needs prints it, lists every method the app calls; it lacks these the issue names: (it lists ${JSON.stringify(needs.features)})`).toEqual([]);
    expect(needs.features.filter((m) => !FEATURES.includes(m)), `#1846 FEATURES in packages/hub/src/wire.ts lists every method the app needs; it lacks these`).toEqual([]);
  }, BUILD_MS + 120_000);
});
