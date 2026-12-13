import { afterAll, describe, expect, it } from 'vitest';
import { blocked, cleanup, firstLaunchScreen, guidanceOf, hubDownActionsOn, ID, MINUTE, setUpButtonOn, stoppedFailures, stoppedScreen } from './helpers.ts';

afterAll(cleanup, MINUTE);

describe(`#5446 AC3 ${ID.stopped} a compatible stopped service and a first launch`, () => {
  it(`${ID.stopped} a compatible hub stopped after Set up keeps its line and its Restart the hub main action, with no update`, async () => {
    const failures = stoppedFailures(guidanceOf(await stoppedScreen()));
    expect(failures, failures.join('\n')).toEqual([]);
  }, 120 * MINUTE);

  it(`${ID.stopped} a first launch before Set up shows the Set up button and no hub-down action`, async () => {
    const screen = await firstLaunchScreen();
    if (!setUpButtonOn(screen)) blocked(`a home with nothing of DeepBuild in it doesn't show the Set up button on ${screen.where}`);
    const shown = hubDownActionsOn(screen);
    expect(shown, `first launch shows a hub-down action before Set up has run: ${shown.join(', ')}`).toEqual([]);
  }, 120 * MINUTE);
});
