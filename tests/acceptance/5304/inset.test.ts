import { afterAll, describe, expect, it } from 'vitest';
import { cleanup, gapFailures, hubDownScreen, ID, insetFailures, MINUTE, noticeOf, olderHubScreen } from './helpers.ts';

afterAll(cleanup, MINUTE);

describe(`#5304 AC1 ${ID.inset} the login-service notice in the sidebar`, () => {
  it(`${ID.inset} with the hub down after Set up, the notice and its Restart the hub button start where the sidebar rows start`, async () => {
    const screen = await hubDownScreen();
    const failures = insetFailures(screen, noticeOf(screen));
    expect(failures, failures.join('\n')).toEqual([]);
  }, 120 * MINUTE);

  it(`${ID.inset} on the older-hub screen, the notice lines up with the sidebar rows and sits the sidebar's gap below the older-hub paragraph`, async () => {
    const screen = await olderHubScreen();
    const notice = noticeOf(screen);
    const failures = [...insetFailures(screen, notice), ...gapFailures(screen, notice)];
    expect(failures, failures.join('\n')).toEqual([]);
  }, 120 * MINUTE);
});
