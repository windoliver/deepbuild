import { join } from 'node:path';
import { describe, it } from 'vitest';
import {
  AC, FULL, STILL_MS, TIMEOUT, ZOOM_BOUNDS, cameraDifferences, cameraOf, done, exportMap, flatViewOf, noticesOf, none, openMap, seen, sleep, useBrowsers,
  useFileTemp, useShow, viewDifferences,
} from './helpers.ts';

const builds = useShow([FULL]);
const fileTemp = useFileTemp();
const browsers = useBrowsers();
let bundle = '';
const map = (): string => (bundle ||= exportMap(builds(FULL), fileTemp(), join(fileTemp(), 'bundle'), { places: false }, 'the map'));
const PAST_ZOOM = '#view=600,375,9';
const UNREADABLE = '#view=abc';

describe(`${AC[3]} a view past the bounds opens clamped and says so, and one the player can't read opens at the start and says so`, () => {
  it(`${AC[3]} ${PAST_ZOOM} opens at zoom ${ZOOM_BOUNDS[1]}, the zoom bound, with one view_clamped notice naming zoom, 9 and ${ZOOM_BOUNDS[1]}`, async () => {
    const page = await openMap(browsers, map(), PAST_ZOOM);
    await sleep(STILL_MS);
    const opened = await seen(page.tab, PAST_ZOOM);
    const f = viewDifferences({ x: 600, y: 375, zoom: ZOOM_BOUNDS[1] }, flatViewOf(opened, PAST_ZOOM), PAST_ZOOM, 'clamped to the zoom bound it is');
    const zoom = cameraOf(opened, PAST_ZOOM).zoom;
    if (!(Math.abs(zoom - ZOOM_BOUNDS[1]) <= 1e-5)) f.push(`${PAST_ZOOM}: probe().camera.zoom is ${zoom}, not ${ZOOM_BOUNDS[1]}`);
    const notices = await noticesOf(page.tab, 'view_clamped');
    if (notices.length !== 1) f.push(`${PAST_ZOOM} shows ${notices.length} view_clamped notices, not one: ${JSON.stringify(notices)}`);
    for (const word of ['zoom', '9', String(ZOOM_BOUNDS[1])]) if (!notices.some((n) => n.includes(word))) f.push(`${PAST_ZOOM}: no view_clamped notice names ${word}: ${JSON.stringify(notices)}`);
    await done(page);
    none(f, `${PAST_ZOOM} opened clamped`);
  }, TIMEOUT);

  it(`${AC[3]} ${UNREADABLE} opens at the start, time 0 and the plain page's camera, with a link notice holding the fragment`, async () => {
    const plain = await openMap(browsers, map());
    await sleep(STILL_MS);
    const start = await seen(plain.tab, 'the map at its plain address');
    await done(plain);
    const page = await openMap(browsers, map(), UNREADABLE);
    await sleep(STILL_MS);
    const opened = await seen(page.tab, UNREADABLE);
    const f = [
      ...viewDifferences(flatViewOf(start, 'the plain start'), flatViewOf(opened, UNREADABLE), UNREADABLE, 'the plain start\'s is'),
      ...cameraDifferences(cameraOf(start, 'the plain start'), cameraOf(opened, UNREADABLE), UNREADABLE, 'the plain start has'),
    ];
    if (opened.time !== 0) f.push(`${UNREADABLE} opens at ${opened.time} s, not at the start`);
    const notices = await noticesOf(page.tab, 'link');
    if (!notices.some((n) => n.includes(UNREADABLE.slice(1)))) f.push(`${UNREADABLE}: no link notice holds "${UNREADABLE.slice(1)}": ${JSON.stringify(notices)}`);
    await done(page);
    none(f, `${UNREADABLE} opened at the start`);
  }, TIMEOUT);
});
