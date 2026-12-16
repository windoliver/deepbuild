import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, FLIGHT_MS, FULL, GOTO, PLANTED, SHARE, STILL_MS, TIDE_DEFAULT, TIMEOUT, allowClipboard, clickOn, done, exportMap, failsNaming, hex64, none, obj, openMap,
  optionsListed, panAndZoom, pressEnter, seen, show, sleep, typeText, useBrowsers, useShow, useTemp, type JsonObject,
} from './helpers.ts';

const builds = useShow([FULL]);
const temp = useTemp();
const browsers = useBrowsers();
const OPENED_AT = '#view=700,400,1.5';
const COMPARED = ['step', 'step_hash', 'checkpoint_hashes', 'track_hash', 'entries'] as const;

function recordDifferences(without: JsonObject, used: JsonObject): string[] {
  const f = COMPARED.filter((k) => JSON.stringify(used[k]) !== JSON.stringify(without[k]))
    .map((k) => `probe().${k} is ${show(used[k] ?? null, 600)} through a session that uses all three, ${show(without[k] ?? null, 600)} through one that doesn't`);
  const a = obj(without['values'], 'probe().values without use');
  const b = obj(used['values'], 'probe().values with use');
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) f.push(`probe().values["${k}"] is ${show(b[k] ?? null, 300)} through a session that uses all three, ${show(a[k] ?? null, 300)} through one that doesn't`);
  }
  return f;
}

async function viewerClassFailures(planted?: string): Promise<string[]> {
  const what = `the map with its places${planted ? ` (planted ${planted})` : ''}`;
  const out = exportMap(builds(FULL), temp(), join(temp(), 'bundle'), { places: true, ...(planted ? { planted } : {}) }, what);
  const plain = await openMap(browsers, out);
  await sleep(STILL_MS);
  const without = (await seen(plain.tab, `${what}, not used`)).probe;
  await done(plain);
  hex64(without['track_hash'], 'probe().track_hash through a session that uses none of the three');
  expect(obj(without['values'], 'probe().values')['controls/tide/value'], 'probe() reads the slider tide at its default').toBe(TIDE_DEFAULT);
  const used = await openMap(browsers, out, OPENED_AT);
  await allowClipboard(used);
  await panAndZoom(used.tab);
  await sleep(STILL_MS);
  await clickOn(used.tab, SHARE);
  await sleep(500);
  await clickOn(used.tab, GOTO);
  const asked = used.tab.requests.length;
  await typeText(used.tab, 'harb');
  const listed = await optionsListed(used.tab);
  await sleep(1_000);
  const sent = used.tab.requests.slice(asked);
  expect(listed.length, `typing "harb" in Go to lists places: ${JSON.stringify(listed)}`).toBeGreaterThan(0);
  await pressEnter(used.tab);
  await sleep(FLIGHT_MS);
  const withUse = (await seen(used.tab, `${what}, used`)).probe;
  await done(used);
  return [...recordDifferences(without, withUse), ...sent.map((url) => `a request left the page while searching: ${url}`)];
}

describe(`${AC[5]} a link's view, Share and Go to are viewer input: the record is a session's that uses none of them`, () => {
  it(`${AC[5]} the input track's hash and every evaluated value are equal through a session opened at ${OPENED_AT} that pans, zooms, shares and goes to a place and one that doesn't, and no request leaves the page while searching`, async () => {
    none(await viewerClassFailures(), 'a session that uses the view link, Share and Go to against one that doesn\'t');
  }, TIMEOUT);

  it(`${AC[5]} the planted ${PLANTED.setsControl}, which writes the fragment's last number as an input entry on the first control, fails, naming track_hash`, async () => {
    failsNaming(await viewerClassFailures(PLANTED.setsControl), 'track_hash', `the planted ${PLANTED.setsControl}`);
  }, TIMEOUT);
});
