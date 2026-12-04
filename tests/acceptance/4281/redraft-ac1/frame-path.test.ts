import { afterAll, describe, expect, it } from 'vitest';
import { AC1, MINUTE, asks, atRefresh, cleanup, hold, median, openStillWindow, requireWindows, settle, type Plant } from './helpers.ts';

const HOLD_SECONDS = 5;
const ASKS = 10;

afterAll(cleanup, 2 * MINUTE);

async function stillHold(plant?: Plant) {
  requireWindows();
  const probe = await openStillWindow(plant);
  const settled = await settle(probe);
  expect(settled.quiet, `the window stops drawing within 15 s of its first frame; it drew ${settled.drawn} frames meanwhile; ${probe.said()}`).toBe(true);
  return hold(probe, HOLD_SECONDS);
}

async function askedFrames(plant?: Plant) {
  requireWindows();
  const probe = await openStillWindow(plant);
  const settled = await settle(probe);
  expect(settled.quiet, `the window stops drawing within 15 s of its first frame; it drew ${settled.drawn} frames meanwhile; ${probe.said()}`).toBe(true);
  const window = await hold(probe, 1);
  const asked = await asks(probe, ASKS);
  return { refreshMs: 1000 / window.refreshHz, ...asked };
}

describe(`${AC1} On Windows, a still app window draws no frame and wakes no thread at its display's refresh, and asking for a frame draws one within a refresh`, () => {
  it(`${AC1} a still app window held 5 s draws 0 frames, and none of the app's threads wakes on a quarter or more of its display's refreshes`, async () => {
    const h = await stillHold();
    expect(h.frames, `frames presented in the ${h.seconds.toFixed(2)} s hold`).toBe(0);
    expect(atRefresh(h), `threads waking at the ${h.refreshHz} Hz refresh over ${h.seconds.toFixed(2)} s (${h.threads.length} threads read)`).toEqual([]);
  }, 30 * MINUTE);

  it(`${AC1} asking a still window for a frame draws one, with the median of ten asks answered within one refresh of the display`, async () => {
    const a = await askedFrames();
    expect(a.undrawn, `asks that drew no frame within 1 s, of ${ASKS}`).toBe(0);
    expect(median(a.ms), `ms from each ask to its presented frame, against one refresh of ${a.refreshMs.toFixed(2)} ms: ${a.ms.map((ms) => ms.toFixed(2)).join(', ')}`).toBeLessThanOrEqual(a.refreshMs);
  }, 30 * MINUTE);

  it(`${AC1} (wrong program) the base's VSync thread, planted as DEEP_FRAME_PLANT=vsync_every_refresh, wakes at every refresh of a still window, and the check names its threads`, async () => {
    const h = await stillHold('vsync_every_refresh');
    expect(atRefresh(h).length, `threads the check finds waking at the ${h.refreshHz} Hz refresh in the planted hold: ${JSON.stringify(h.threads.filter((t) => t.wakes > 0))}`).toBeGreaterThan(0);
  }, 30 * MINUTE);

  it(`${AC1} (wrong program) a parked worker that ignores the ask and wakes on a 100 ms timer, planted as DEEP_FRAME_PLANT=polls_100ms, answers asks later than a refresh, and the check fails it`, async () => {
    const a = await askedFrames('polls_100ms');
    expect(a.undrawn > 0 || median(a.ms) > a.refreshMs, `the planted asks: ${a.undrawn} undrawn, ms ${a.ms.map((ms) => ms.toFixed(2)).join(', ')}, against one refresh of ${a.refreshMs.toFixed(2)} ms`).toBe(true);
  }, 30 * MINUTE);
});
