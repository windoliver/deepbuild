import { afterAll, describe, expect, it } from 'vitest';
import { blocked, cleanup, firstLaunchHome, firstScreen, hubDownScreen, hubNoticeOn, ID, MINUTE, setUpButtonOn } from './helpers.ts';

afterAll(cleanup, MINUTE);

describe(`#5304 AC2 ${ID.firstLaunch} the first-launch Set up screen`, () => {
  it(`${ID.firstLaunch} on first launch the Set up screen shows no hub notice, and once Set up has run the hub down shows it`, async () => {
    const after = hubNoticeOn(await hubDownScreen());
    if (!after.length) blocked('with the hub down after Set up the app shows no hub notice, so its absence on first launch proves nothing');
    const screen = await firstScreen(firstLaunchHome());
    if (!setUpButtonOn(screen)) blocked(`a home with nothing of DeepBuild in it doesn't show the Set up button on ${screen.where}`);
    const shown = hubNoticeOn(screen);
    expect(shown, `first launch: the Set up screen shows the hub notice before Set up has run: ${shown.join(', ')}`).toEqual([]);
  }, 120 * MINUTE);
});
