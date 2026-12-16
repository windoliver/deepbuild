import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, FULL, GOTO, REPO, SHARE, STILL_MS, TIMEOUT, allowClipboard, clickOn, clipboardText, done, exportMap, inconclusive, openInNewPage, openMap, panAndZoom,
  wholePageScreenshot, sha256, sleep, typeText, useBrowsers, useShow, useTemp, type JsonValue,
} from './helpers.ts';

const builds = useShow([FULL]);
const temp = useTemp();
const browsers = useBrowsers();
const PICTURES = join(REPO, 'docs', 'evidence', '1270');
const TASTE = join(REPO, 'tests', 'acceptance', '1270', 'TASTE.json');
const NAMES = ['view-it-came-from.png', 'shared-link-opened.png', 'goto-mid-typing.png'] as const;

async function takePictures(): Promise<void> {
  const out = exportMap(builds(FULL), temp(), join(temp(), 'bundle'), { places: true }, 'the map with its places');
  const page = await openMap(browsers, out);
  await allowClipboard(page);
  await panAndZoom(page.tab);
  await sleep(STILL_MS);
  await clickOn(page.tab, SHARE);
  await sleep(500);
  const link = await clipboardText(page.tab);
  expect(link, 'Share copies a link carrying #view=').toMatch(/#view=/);
  mkdirSync(PICTURES, { recursive: true });
  writeFileSync(join(PICTURES, NAMES[0]), await wholePageScreenshot(page.tab));
  const fresh = await openInNewPage(page, link);
  writeFileSync(join(PICTURES, NAMES[1]), await wholePageScreenshot(fresh));
  await clickOn(fresh, GOTO);
  await typeText(fresh, 'caf');
  await sleep(500);
  writeFileSync(join(PICTURES, NAMES[2]), await wholePageScreenshot(fresh));
  await done(page);
}

describe(`${AC[6]} a shared link opened fresh beside the view it came from, the Go to list mid-typing, and the one taste call on them`, () => {
  it(`${AC[6]} the check run takes the pictures from the web player, and the recorded call on exactly them says they look right; with none the run is INCONCLUSIVE, never PASS`, async () => {
    await takePictures();
    const hashes = Object.fromEntries(NAMES.map((f) => [f, sha256(readFileSync(join(PICTURES, f)))]));
    const listed = NAMES.map((f) => `  ${join('docs', 'evidence', '1270', f)}  ${hashes[f]}`).join('\n');
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/1270/TASTE.json (README: The taste call)`);
    let call: JsonValue;
    try { call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    expect(typeof call === 'object' && call !== null && !Array.isArray(call), 'TASTE.json is an object').toBe(true);
    const c = call as Record<string, JsonValue>;
    expect(c['issue'], 'TASTE.json: issue').toBe(1270);
    expect(c['criterion'], 'TASTE.json: criterion').toBe(AC[6]);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c['when'] === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(c['when']) && !Number.isNaN(Date.parse(c['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const shots = c['screenshots'];
    expect(typeof shots === 'object' && shots !== null && !Array.isArray(shots), 'TASTE.json: screenshots, by name').toBe(true);
    const recorded = shots as Record<string, JsonValue>;
    expect(Object.keys(recorded).sort(), 'TASTE.json names the three pictures').toEqual([...NAMES].sort());
    const other = NAMES.filter((f) => recorded[f] !== hashes[f]);
    if (other.length) inconclusive(`the recorded call (${String(c['who'])}, ${String(c['when'])}) was made on other pictures: ${other.map((f) => `${f} recorded ${String(recorded[f])}, this run's ${hashes[f]}`).join('; ')}`);
    if (c['verdict'] === 'looks_wrong') expect.fail(`the owner's taste call (${String(c['who'])}, ${String(c['when'])}) says they don't look right${typeof c['note'] === 'string' ? `: ${c['note']}` : ''}`);
    console.log(`${AC[6]}: taste call recorded by ${String(c['who'])} at ${String(c['when'])}: looks right`);
  }, TIMEOUT);
});
