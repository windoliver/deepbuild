import { join } from 'node:path';
import { describe, it } from 'vitest';
import {
  AC, FULL, PLANTED, STILL_MS, TIMEOUT, cameraDifferences, cameraOf, done, exportMap, failsNaming, flatViewOf, fragmentFailures, none, openInNewPage, openMap,
  panAndZoom, seen, sleep, useBrowsers, useShow, useTemp,
} from './helpers.ts';

const shows = useShow([FULL]);
const temp = useTemp();
const browsers = useBrowsers();

async function viewLinkFailures(planted?: string): Promise<string[]> {
  const what = `the map${planted ? ` (planted ${planted})` : ''}`;
  const out = exportMap(shows(FULL), temp(), join(temp(), 'bundle'), { places: false, ...(planted ? { planted } : {}) }, what);
  const page = await openMap(browsers, out);
  const before = await seen(page.tab, `${what} at its start`);
  const start = flatViewOf(before, `${what} at its start`);
  await panAndZoom(page.tab);
  await sleep(STILL_MS);
  const after = await seen(page.tab, `${what} after a pan and zoom`);
  const moved = flatViewOf(after, `${what} after a pan and zoom`);
  const f: string[] = [];
  if (moved.zoom === start.zoom || (moved.x === start.x && moved.y === start.y)) f.push(`the pan and zoom left the view at ${JSON.stringify(moved)}, from ${JSON.stringify(start)}`);
  if (after.history !== before.history) f.push(`history.length went from ${before.history} to ${after.history} over the pan and zoom`);
  f.push(...fragmentFailures(after, `after the pan and zoom and ${STILL_MS} ms still`));
  const reopened = await openInNewPage(page, after.href);
  f.push(...cameraDifferences(cameraOf(after, 'the view it came from'), cameraOf(await seen(reopened, after.href), after.href), `${after.href} opened in a new page`, 'the view it came from has'));
  await done(page);
  return f;
}

describe(`${AC[1]} the address carries the view by replacing it, and a new page opened at it shows the same camera`, () => {
  it(`${AC[1]} after a pan and zoom and 0.5 s still the address carries #view= with history's length unchanged, and the address opened in a new page gives the same camera within 1e-5 of each value`, async () => {
    none(await viewLinkFailures(), 'the view written into the address and read back in a new page');
  }, TIMEOUT);

  it(`${AC[1]} the planted ${PLANTED.pushesHistory}, which pushes a history entry on every move, fails, naming history.length`, async () => {
    failsNaming(await viewLinkFailures(PLANTED.pushesHistory), 'history.length', `the planted ${PLANTED.pushesHistory}`);
  }, TIMEOUT);
});
