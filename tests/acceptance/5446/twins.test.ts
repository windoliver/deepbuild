import { afterAll, describe, expect, it } from 'vitest';
import {
  cleanup, firstLaunchScreen, guidanceOf, hubDownActionsOn, ID, inconclusive, MINUTE, olderAppFailures, olderAppScreen, olderHubFailures, olderHubScreen,
  PLANT, setUpButtonOn, stoppedFailures, stoppedScreen,
} from './helpers.ts';

afterAll(cleanup, MINUTE);

describe('#5446 planted twins', () => {
  it(`${ID.olderHub} planted twin: an older hub whose notice offers Restart the hub as its main action (${PLANT.olderHubRestartOnly}) fails, naming the main action`, async () => {
    const clean = olderHubFailures(guidanceOf(await olderHubScreen()));
    if (clean.length) inconclusive(`the app without the plant already fails, so the plant can't be told from it:\n${clean.join('\n')}`);
    const planted = olderHubFailures(guidanceOf(await olderHubScreen(PLANT.olderHubRestartOnly)));
    expect(planted.filter((f) => f.startsWith('primary: ')), `${PLANT.olderHubRestartOnly} is caught on its main action: ${planted.join('\n')}`).not.toEqual([]);
  }, 120 * MINUTE);

  it(`${ID.olderApp} planted twin: an older app whose notice offers Restart the hub and never names the app (${PLANT.olderAppRestartHub}) fails, naming the hub and the app`, async () => {
    const clean = olderAppFailures(guidanceOf(await olderAppScreen()));
    if (clean.length) inconclusive(`the app without the plant already fails, so the plant can't be told from it:\n${clean.join('\n')}`);
    const planted = olderAppFailures(guidanceOf(await olderAppScreen(PLANT.olderAppRestartHub)));
    expect(planted.filter((f) => f.startsWith('names the hub: ')), `${PLANT.olderAppRestartHub} is caught offering the hub: ${planted.join('\n')}`).not.toEqual([]);
    expect(planted.filter((f) => f.startsWith('app to update: ')), `${PLANT.olderAppRestartHub} is caught not naming the app: ${planted.join('\n')}`).not.toEqual([]);
  }, 120 * MINUTE);

  it(`${ID.stopped} planted twin: a compatible stopped hub told to update first (${PLANT.stoppedSaysUpdate}) fails on its existing path`, async () => {
    const clean = stoppedFailures(guidanceOf(await stoppedScreen()));
    if (clean.length) inconclusive(`the app without the plant already fails, so the plant can't be told from it:\n${clean.join('\n')}`);
    const planted = stoppedFailures(guidanceOf(await stoppedScreen(PLANT.stoppedSaysUpdate)));
    expect(planted.filter((f) => f.startsWith('existing path: ')), `${PLANT.stoppedSaysUpdate} is caught on its existing path: ${planted.join('\n')}`).not.toEqual([]);
  }, 120 * MINUTE);

  it(`${ID.stopped} planted twin: a first launch that shows the hub-down notice before Set up (${PLANT.beforeSetup}) fails, naming its action`, async () => {
    const clean = hubDownActionsOn(await firstLaunchScreen());
    if (clean.length) inconclusive(`the app without the plant already shows a hub-down action on first launch: ${clean.join(', ')}`);
    const screen = await firstLaunchScreen(PLANT.beforeSetup);
    expect(setUpButtonOn(screen), `${screen.where} still shows the Set up screen`).toBe(true);
    expect(hubDownActionsOn(screen), `${PLANT.beforeSetup} is caught, naming the action it shows`).not.toEqual([]);
  }, 120 * MINUTE);
});
