import { afterEach, describe, expect, it } from 'vitest';
import { blocked, cleanup, CRITERION, deepShow, FIGURE, fixtureSession, normalized, PHRASE, RealApp } from './helpers.ts';

afterEach(cleanup, 60_000);

describe(`${CRITERION} a session's canvas drawn by deep_show appears in the real app's window`, () => {
  it(`${CRITERION} the phrase a fixture session draws through deep_show is read off the real app's window on that session's page`, async () => {
    const f = await fixtureSession();
    const app = await RealApp.launch(f);
    const page = `session/${f.session}`;
    await app.openPage(page);
    const shown = await deepShow(f.stand, { doc: null, document: FIGURE, t: '0s', include: ['issues'] }, 'deep_show of the fixture session');
    if (shown.reply['outcome'] !== 'presented') blocked(`deep_show answered ${JSON.stringify(shown.reply).slice(0, 600)}, not presented, so there is no canvas for the window to show`);
    const lines = await app.textShownWithin(PHRASE, 30_000);
    const found = normalized(lines).includes(PHRASE.toLowerCase());
    const why = found ? null : await app.whyUnreadable();
    if (why) blocked(`${why}, so the window couldn't be read; it reads ${JSON.stringify(lines).slice(0, 600)}`);
    expect(found, `${CRITERION}: the real app's window on ${page} shows the canvas the session drew through deep_show, "${PHRASE}"; read off the window, it shows ${JSON.stringify(lines).slice(0, 800)}`).toBe(true);
  }, 30 * 60_000);
});
