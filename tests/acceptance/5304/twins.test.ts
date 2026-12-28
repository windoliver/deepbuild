import { afterAll, describe, expect, it } from 'vitest';
import {
  cleanup, deepStandsInFrom, firstLaunchHome, firstScreen, gapFailures, hubNoticeOn, ID, inconclusive, insetFailures, MINUTE, needCli, noticeOf, olderHubParagraph,
  olderHubScreen, PLANT, setUpButtonOn, setUpHome, updateLineNeverChecked, valueWords, type Screen,
} from './helpers.ts';

afterAll(cleanup, MINUTE);

const layoutFailures = (s: Screen): string[] => {
  const notice = noticeOf(s);
  return [...insetFailures(s, notice), ...gapFailures(s, notice)];
};

describe('#5304 planted twins', () => {
  it(`${ID.inset} planted twin: a notice drawn at the list's edge, flush under the older-hub paragraph (${PLANT.atListEdge}), fails on its inset and on its gap`, async () => {
    const clean = layoutFailures(await olderHubScreen());
    if (clean.length) inconclusive(`the app without the plant already fails, so the plant can't be told from it:\n${clean.join('\n')}`);
    const planted = layoutFailures(await olderHubScreen(PLANT.atListEdge));
    expect(planted.filter((f) => f.startsWith('inset: ')), `${PLANT.atListEdge} is caught on its inset: ${planted.join('\n')}`).not.toEqual([]);
    expect(planted.filter((f) => f.startsWith('gap: ')), `${PLANT.atListEdge} is caught on its gap: ${planted.join('\n')}`).not.toEqual([]);
  }, 120 * MINUTE);

  it(`${ID.firstLaunch} planted twin: a Set up screen that shows the hub notice before Set up has run (${PLANT.beforeSetup}) fails, naming the notice`, async () => {
    const clean = hubNoticeOn(await firstScreen(firstLaunchHome()));
    if (clean.length) inconclusive(`the app without the plant already shows the hub notice on first launch: ${clean.join(', ')}`);
    const screen = await firstScreen(firstLaunchHome(), PLANT.beforeSetup);
    expect(setUpButtonOn(screen), `${screen.where} still shows the Set up screen`).toBe(true);
    expect(hubNoticeOn(screen), `${PLANT.beforeSetup} is caught, naming the notice it shows`).not.toEqual([]);
  }, 120 * MINUTE);

  it(`${ID.copy} planted twin: an older-hub paragraph that says the hub speaks contract none (${PLANT.contractNone}) fails, naming none`, async () => {
    const clean = valueWords((await olderHubParagraph()).screen);
    if (clean.length) inconclusive(`the app without the plant already shows a value word: ${clean.join('\n')}`);
    const planted = valueWords((await olderHubParagraph(PLANT.contractNone)).screen);
    expect(planted.filter((f) => f.startsWith('"none" as a value')), `${PLANT.contractNone} is caught, naming none: ${planted.join('\n')}`).not.toEqual([]);
  }, 120 * MINUTE);

  it(`${ID.copy} planted twin: an update line that says the last check was never (twins/says-last-check-never.mjs as deep) fails in the app, naming never`, async () => {
    needCli();
    const clean = valueWords(await updateLineNeverChecked('app', setUpHome()));
    if (clean.length) inconclusive(`the app without the plant already shows a value word: ${clean.join('\n')}`);
    const h = setUpHome();
    deepStandsInFrom(h, 'says-last-check-never.mjs');
    const planted = valueWords(await updateLineNeverChecked('app', h));
    expect(planted.filter((f) => f.startsWith('"never" as a value')), `the planted deep is caught through the app, naming never: ${planted.join('\n')}`).not.toEqual([]);
  }, 120 * MINUTE);
});
