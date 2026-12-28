import { join } from 'node:path';
import { describe, it } from 'vitest';
import {
  AC, CAFE, FLIGHT_MS, FULL, GOTO, HARBOUR, PLACES, TIMEOUT, clearField, clickOn, done, exportMap, framingFailures, none, openMap, optionsListed, pressEnter, seen,
  sleep, typeText, useBrowsers, useShow, useTemp,
} from './helpers.ts';

const builds = useShow([FULL]);
const temp = useTemp();
const browsers = useBrowsers();
const NOWHERE = 'qzx';

describe(`${AC[4]} Go to finds the piece's places as you type and flies to one, framing its bounds`, () => {
  it(`${AC[4]} among ${PLACES.length} places "harb" lists ${HARBOUR.name} first, "cafe" finds ${CAFE.name}, Enter flies to the place listed first framing its bounds, and "${NOWHERE}" lists nothing`, async () => {
    const out = exportMap(builds(FULL), temp(), join(temp(), 'bundle'), { places: true }, 'the map with its places');
    const page = await openMap(browsers, out);
    const f: string[] = [];
    await clickOn(page.tab, GOTO);
    await typeText(page.tab, 'harb');
    const harb = await optionsListed(page.tab);
    if (harb[0] !== HARBOUR.name) f.push(`typing "harb" lists ${JSON.stringify(harb)}, not ${HARBOUR.name} first`);
    await pressEnter(page.tab);
    await sleep(FLIGHT_MS);
    f.push(...framingFailures(await seen(page.tab, 'Enter on "harb"'), HARBOUR, 'Enter on "harb"'));
    await clearField(page.tab, GOTO);
    await typeText(page.tab, 'cafe');
    const cafe = await optionsListed(page.tab);
    if (!cafe.includes(CAFE.name)) f.push(`typing "cafe" lists ${JSON.stringify(cafe)}, without ${CAFE.name}`);
    await pressEnter(page.tab);
    await sleep(FLIGHT_MS);
    f.push(...framingFailures(await seen(page.tab, 'Enter on "cafe"'), CAFE, 'Enter on "cafe"'));
    await clearField(page.tab, GOTO);
    await typeText(page.tab, NOWHERE);
    const nothing = await optionsListed(page.tab);
    if (nothing.length) f.push(`typing "${NOWHERE}" lists ${JSON.stringify(nothing)}`);
    await done(page);
    none(f, 'Go to over the map\'s places');
  }, TIMEOUT);
});
