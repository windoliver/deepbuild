import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { LOOK, datelineDoc, lineDoc, seamBox, silkRoad } from './fixtures.ts';
import { AC, REPO, TIMEOUT, answers, importGeojson, inconclusive, obj, removeStores, sha256, shapesOf, storeOf, type JsonObject, type JsonValue } from './helpers.ts';
import { decodeLayer, lineAt, run } from './shapes.ts';

afterAll(removeStores);

const OUT = join(REPO, 'target', 'acceptance', '1362');
const TASTE = join(REPO, 'tests', 'acceptance', '1362', 'TASTE.json');
const NAMES = ['line-albers.png', 'line-equirectangular.png', 'dateline-box.png'];

function drawPictures(): void {
  mkdirSync(OUT, { recursive: true });
  const silk = decodeLayer(shapesOf(importGeojson(silkRoad(), 'name'), 'the line Silk'), 'the line Silk');
  const line = lineAt(silk, 'Silk', 'the line Silk');
  const points = line.arcs.flatMap((ref) => run(silk, ref));
  const seam = shapesOf(importGeojson(seamBox(), 'name'), 'the date-line box');
  const store = storeOf(seam);
  const drawings: [string, JsonObject][] = [
    ['line-albers.png', lineDoc('albers', points)],
    ['line-equirectangular.png', lineDoc('equirectangular', points)],
    ['dateline-box.png', datelineDoc(sha256(seam))],
  ];
  answers('raster', drawings.map(([name, doc]) => ({ out: join(OUT, name), doc, look: LOOK, t: 0, view: { zoom: 2 }, store })));
}

describe(`${AC[6]} the check run's pictures and the one taste call on them`, () => {
  it(`${AC[6]} the check run draws the line fixture on albers and on equirectangular and the date-line box from the fixture documents, and the recorded call on exactly those says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    drawPictures();
    const hashes = Object.fromEntries(NAMES.map((name) => [name, sha256(readFileSync(join(OUT, name)))]));
    const listed = NAMES.map((name) => `  target/acceptance/1362/${name}  ${hashes[name]}`).join('\n');
    console.log(`${AC[6]}: the check run's pictures:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them in the session\n${listed}\nand record the answer in tests/acceptance/1362/TASTE.json (README: The taste call)`);
    const call = obj(JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue, 'TASTE.json');
    expect([call['issue'], call['criterion']], 'TASTE.json names this criterion').toEqual([1362, '#1362.7b270be7']);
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
