import { afterAll, describe, it } from 'vitest';
import { AC2, cleanup, expectPageAndRulesWithoutReadme, onMac, readmeHitsFromASession, setUpTwiceAndWarm, startSliceOfANewSession } from './helpers.ts';

afterAll(cleanup, 60_000);

describe(`${AC2} the start slice holds checkout-web's page and your rules, and nothing from the fetched README`, () => {
  it(`${AC2} a checkout-web session's SessionStart, after setup ran twice, holds its page and your rule but nothing of the README, which deep_search returns marked outside`, async () => {
    onMac();
    const w = await setUpTwiceAndWarm();
    expectPageAndRulesWithoutReadme(await startSliceOfANewSession(w), await readmeHitsFromASession(w));
  }, 900_000);
});
