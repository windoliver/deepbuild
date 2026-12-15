import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, CRITERION, drawThroughDeepShow, FIGURE, liveSession, PHRASE, quote, RealApp, screenFree } from './helpers.ts';

afterEach(cleanup, 60_000);

describe(`${CRITERION} A session's canvas drawn by deep_show appears in the real app's window`, () => {
  it(`${CRITERION} words a live session draws through deep_show while the real app shows its page are read off the real app's window`, async () => {
    await screenFree();
    const w = await liveSession();
    const app = await RealApp.launch(w.home);
    await app.open(`session/${w.session.id}`);
    await drawThroughDeepShow(w, FIGURE);
    const seen = await app.readFor(PHRASE, 60_000);
    expect(seen.found, `${CRITERION}: the real app's window, on session/${w.session.id}'s page, shows "${PHRASE}", which that session drew through deep_show; read from the window: ${quote(seen.texts)}`).toBe(true);
  }, 360 * 60_000);
});
