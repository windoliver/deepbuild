import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { LOOK, bordersDoc, elbow, elbowDoc, one, threeDoc, threeRegions, twoPeriodFiles } from './fixtures.ts';
import { AC, REPO, TIMEOUT, answers, importShapes, inconclusive, obj, removeStores, sha256, shapeImport, shapesOf, storeOf, type JsonObject, type JsonValue } from './helpers.ts';

afterAll(removeStores);

const OUT = join(REPO, 'target', 'acceptance', '899');
const TASTE = join(REPO, 'tests', 'acceptance', '899', 'TASTE.json');
const NAMES = ['three-regions.png', 'borders-1900.png', 'borders-1950.png', 'elbow-label.png'];

function drawPictures(): void {
  mkdirSync(OUT, { recursive: true });
  const three = shapesOf(importShapes(shapeImport('geojson', one(threeRegions()), { key: 'code' })), 'the three regions');
  const borders = shapesOf(importShapes(shapeImport('geojson', twoPeriodFiles(), { key: 'id' })), 'the two period files');
  const l = shapesOf(importShapes(shapeImport('geojson', one(elbow()), { key: 'name' })), 'the L-shaped region');
  const store = storeOf(three, borders, l);
  const drawings: [string, JsonObject][] = [
    ['three-regions.png', threeDoc(sha256(three))],
    ['borders-1900.png', bordersDoc(sha256(borders), 1900)],
    ['borders-1950.png', bordersDoc(sha256(borders), 1950)],
    ['elbow-label.png', elbowDoc(sha256(l))],
  ];
  answers('raster', drawings.map(([name, doc]) => ({ out: join(OUT, name), doc, look: LOOK, t: 0, view: { zoom: 2 }, store })));
}

describe(`${AC[10]} the check run's pictures and the one taste call on them`, () => {
  it(`${AC[10]} the check run draws the three regions, the two-period borders with only changed ones ghosted and the L's label from the canvas's own frames, and the recorded call on exactly those says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    drawPictures();
    const hashes = Object.fromEntries(NAMES.map((name) => [name, sha256(readFileSync(join(OUT, name)))]));
    const listed = NAMES.map((name) => `  target/acceptance/899/${name}  ${hashes[name]}`).join('\n');
    console.log(`${AC[10]}: the check run's pictures:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them in the session\n${listed}\nand record the answer in tests/acceptance/899/TASTE.json (README: The taste call)`);
    const call = obj(JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue, 'TASTE.json');
    expect([call['issue'], call['criterion']], 'TASTE.json names this criterion').toEqual([899, '#899.17d62d54']);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(String(call['who'] ?? '').trim(), 'TASTE.json: who made the call').not.toBe('');
    expect(Number.isNaN(Date.parse(String(call['when']))), 'TASTE.json: when, an ISO 8601 time').toBe(false);
    const recorded = obj(call['screenshots'], 'TASTE.json: screenshots');
    expect(Object.keys(recorded).sort(), 'TASTE.json: screenshots names the pictures').toEqual([...NAMES].sort());
    const other = NAMES.filter((name) => recorded[name] !== hashes[name]);
    if (other.length) inconclusive(`the recorded call was made on other pictures: ${other.join(', ')} differ from this run's`);
    expect(call['verdict'], `the taste call says they don't look right: ${String(call['note'] ?? '')}`).toBe('looks_right');
  }, TIMEOUT);
});
