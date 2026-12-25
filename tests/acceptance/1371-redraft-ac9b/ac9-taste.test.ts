import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { frameAt, framesOf, readNamed, view3d, writeJson } from '../506/helpers.ts';
import { LOOK2D, coverFigure, drapedScene, importCover, look3d } from '../1371/fixtures.ts';
import { AC, REPO, TIMEOUT, gpu, inconclusive, obj, putAsset, removeTemps, render, requireMetal, sha256, temp, type JsonObject, type JsonValue } from '../1371/helpers.ts';
import { COVER_PAGE, COVER_ZOOM, DRAPE_CAM, DRAPE_SUN, SPIKE_CAM, spikeMap } from './fixtures.ts';

afterAll(removeTemps);

const FOLDER = '1371-redraft-ac9b';
const CRITERION = '#1371.5b3f5aee';
const OUT = join(REPO, 'target', 'acceptance', FOLDER);
const TASTE = join(REPO, 'tests', 'acceptance', FOLDER, 'TASTE.json');
const NAMES = ['thematic-grid.png', 'draped-plate.png', 'spike-map.png'];

function drawPictures(): void {
  mkdirSync(OUT, { recursive: true });
  const grid = importCover();
  const sha = sha256(grid);
  const store = temp('store');
  const gridPath = putAsset(store, grid);
  render('raster', [{ out: join(OUT, 'thematic-grid.png'), doc: { ...coverFigure(sha), size: [...COVER_PAGE] }, look: LOOK2D, t: 0, view: { zoom: COVER_ZOOM }, store }]);

  const frames = temp('frames');
  const scenes: [string, JsonObject, [number, number]][] = [
    ['draped-plate.png', drapedScene(sha, { sun: DRAPE_SUN, cam: DRAPE_CAM }), DRAPE_CAM.size],
    ['spike-map.png', spikeMap(), SPIKE_CAM.size],
  ];
  const replies = gpu(frames, scenes.map(([name, doc, size]) => view3d({ doc: writeJson(frames, name.replace('.png', ''), doc), look: look3d(), size, assets: { [sha]: gridPath } })));
  replies.forEach((reply, i) => {
    const [name] = scenes[i]!;
    const frame = frameAt(framesOf(reply, name), 0, name);
    writeFileSync(join(OUT, name), readNamed(frames, frame.final, 'png', name));
  });
}

describe(`${AC[9]} the check run's three pictures and the one taste call on them`, () => {
  it(`${AC[9]} the check run draws the thematic grid with its hole and key, the grid draped on its plate, and the spike map with its key from the fixture documents through the canvas's own frames, and the recorded call on exactly those says they look right; with none, or one on other pictures, the run is INCONCLUSIVE, never PASS`, () => {
    requireMetal();
    drawPictures();
    const hashes = Object.fromEntries(NAMES.map((name) => [name, sha256(readFileSync(join(OUT, name)))]));
    const listed = NAMES.map((name) => `  target/acceptance/${FOLDER}/${name}  ${hashes[name]}`).join('\n');
    console.log(`${AC[9]}: the check run's pictures:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them in the session\n${listed}\nand record the answer in tests/acceptance/${FOLDER}/TASTE.json (README: The taste call)`);
    const call = obj(JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue, 'TASTE.json');
    expect([call['issue'], call['criterion']], 'TASTE.json names this criterion').toEqual([1371, CRITERION]);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(String(call['who'] ?? '').trim(), 'TASTE.json: who made the call').not.toBe('');
    expect(Number.isNaN(Date.parse(String(call['when']))), 'TASTE.json: when, an ISO 8601 time').toBe(false);
    const recorded = obj(call['screenshots'], 'TASTE.json: screenshots');
    const judged = Object.keys(recorded).sort().join(', ');
    if (judged !== [...NAMES].sort().join(', ')) inconclusive(`the recorded call was made on other pictures: it names ${judged}, this run draws ${NAMES.join(', ')}`);
    const other = NAMES.filter((name) => recorded[name] !== hashes[name]);
    if (other.length) inconclusive(`the recorded call was made on other pictures: ${other.join(', ')} differ from this run's`);
    expect(call['verdict'], `the taste call says they don't look right: ${String(call['note'] ?? '')}`).toBe('looks_right');
  }, TIMEOUT);
});
