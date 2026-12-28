import { afterAll, describe, expect, it } from 'vitest';
import { cleanup, guidanceOf, ID, MINUTE, olderAppFailures, olderAppScreen } from './helpers.ts';

afterAll(cleanup, MINUTE);

describe(`#5446 AC2 ${ID.olderApp} an app too old for the hub`, () => {
  it(`${ID.olderApp} a hub speaking a newer major contract: the guidance names the app as what to update and offers no hub restart or hub update as the fix`, async () => {
    const failures = olderAppFailures(guidanceOf(await olderAppScreen()));
    expect(failures, failures.join('\n')).toEqual([]);
  }, 120 * MINUTE);
});
