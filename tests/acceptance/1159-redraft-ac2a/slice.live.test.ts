import { afterAll, describe, it } from 'vitest';
import {
  AC2, SCENARIO, cleanup, expectPageAndRulesWithoutReadme, harnessSessionFolder, liveToken, onMac, readmeHitsFromASession, recordedStartContext, setUpTwiceAndWarm,
} from './helpers.ts';

afterAll(cleanup, 60_000);

describe(`${AC2} (live) the harness's session reads a start slice with checkout-web's page and your rules, and nothing from the fetched README`, () => {
  it(`${AC2} (live) the harness's ${SCENARIO} session in checkout-web records a SessionStart payload holding its page and your rule but nothing of the README`, async () => {
    const token = liveToken();
    onMac();
    const w = await setUpTwiceAndWarm();
    expectPageAndRulesWithoutReadme(recordedStartContext(await harnessSessionFolder(w, token)), await readmeHitsFromASession(w));
  }, 1_800_000);
});
