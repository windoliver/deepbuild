import { afterAll, describe, expect, it } from 'vitest';
import { cleanup, guidanceOf, ID, MINUTE, missingMethodsScreen, olderHubFailures, olderHubScreen } from './helpers.ts';

afterAll(cleanup, MINUTE);

describe(`#5446 AC1 ${ID.olderHub} a hub too old for the app`, () => {
  it(`${ID.olderHub} a hub speaking an older contract: the main action names the update, and the restart comes after it`, async () => {
    const failures = olderHubFailures(guidanceOf(await olderHubScreen()));
    expect(failures, failures.join('\n')).toEqual([]);
  }, 120 * MINUTE);

  it(`${ID.olderHub} a hub on the app's contract that lists none of the methods the app calls: the main action names the update, and the restart comes after it`, async () => {
    const failures = olderHubFailures(guidanceOf(await missingMethodsScreen()));
    expect(failures, failures.join('\n')).toEqual([]);
  }, 120 * MINUTE);
});
