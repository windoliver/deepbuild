import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, REPO, TIMEOUT, accepted, answers, arr, inconclusive, inkedPixels, num, obj, readPng, sha256, show, useDir, useRender, type JsonObject, type JsonValue,
} from './helpers.ts';

const render = useRender();
const dir = useDir();

const ID = '#1374.26e22626';
const MAP = join(REPO, 'tests', 'acceptance', '1374', 'fixtures', 'valley-map.json');
const SHOTS = join(REPO, 'target', 'acceptance', '1374');
const TASTE = join(REPO, 'tests', 'acceptance', '1374', 'TASTE.json');
const NAME = 'rivers-and-ridges.png';

function drawnMap(): string {
  const map = obj(JSON.parse(readFileSync(MAP, 'utf8')) as JsonValue, 'the valley map');
  const out = join(dir(), NAME);
  accepted(answers(render(), 'raster', [{ out, doc: map, look: 'clean', t: 0 }])[0], 'raster of the valley map');
  const image = readPng(out);
  expect([image.width, image.height], 'the picture is the map\'s size').toEqual(arr(map['size'], 'map.size').map((v) => num(v, 'map.size')));
  expect(inkedPixels(image), 'the picture carries ink beside its ground').toBeGreaterThan(0);
  mkdirSync(SHOTS, { recursive: true });
  copyFileSync(out, join(SHOTS, NAME));
  return sha256(readFileSync(join(SHOTS, NAME)));
}

describe(`${AC[7]} names along rivers and ridges on a map, and the one taste call on them`, () => {
  it(`${AC[7]} the run draws the valley map, and the owner's call recorded on exactly that picture says it looks right; with none the run is INCONCLUSIVE, never PASS`, () => {
    const hash = drawnMap();
    const listed = `  ${join('target', 'acceptance', '1374', NAME)}  ${hash}`;
    console.log(`${ID}: the picture raster drew in this run:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach the picture to the PR, show it to the owner in the session\n${listed}\nand record the answer in tests/acceptance/1374/TASTE.json (README: The taste call)`);
    let parsed: JsonValue;
    try { parsed = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    const call: JsonObject = obj(parsed, 'TASTE.json');
    expect(call['issue'], 'TASTE.json: issue').toBe(1374);
    expect(call['criterion'], 'TASTE.json: criterion').toBe(ID);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    const when = call['when'];
    expect(typeof when === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(when) && !Number.isNaN(Date.parse(when)), `TASTE.json: when, an ISO 8601 time, got ${show(when)}`).toBe(true);
    const shots = obj(call['screenshots'], 'TASTE.json: screenshots');
    expect(Object.keys(shots), 'TASTE.json names the one picture').toEqual([NAME]);
    if (shots[NAME] !== hash) inconclusive(`the recorded call (${String(call['who'])}, ${String(when)}) was made on another picture: ${NAME} recorded ${String(shots[NAME])}, drawn now ${hash}`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(call['who'])}, ${String(when)}) says the names don't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
  }, TIMEOUT);
});
