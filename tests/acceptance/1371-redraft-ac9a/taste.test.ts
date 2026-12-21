import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { frameAt, framesOf, readNamed, view3d, writeJson } from '../506/helpers.ts';
import { LOOK2D, drapedScene, importCover, look3d } from '../1371/fixtures.ts';
import {
  AC, REPO, TIMEOUT, gpu, inconclusive, none, obj, putAsset, removeTemps, render, requireMetal, sha256, temp, type JsonObject, type JsonValue,
} from '../1371/helpers.ts';
import {
  DRAPE_SUN, KEY_MARGIN, MARGIN, THEMATIC_PAGE, THEMATIC_ZOOM, VIEW, drapedPoints, glyphsOffPage, keyPoints, outOfFrame, peopleSpikesDoc, spikePoints,
  thematicFigure,
} from './fixtures.ts';

const FOLDER = '1371-redraft-ac9a';
const OUT = join(REPO, 'target', 'acceptance', FOLDER);
const TASTE = join(REPO, 'tests', 'acceptance', FOLDER, 'TASTE.json');
const CRITERION = AC[9].split(' ')[1];
const NAMES = ['thematic-grid.png', 'draped-plate.png', 'spike-map.png'] as const;
type Name = (typeof NAMES)[number];

afterEach(removeTemps);

function finalFrame(dir: string, reply: JsonObject, what: string): Buffer {
  return readNamed(dir, frameAt(framesOf(reply, what), 0, what).final, 'png', what);
}

function drawPictures(): Record<Name, Buffer> {
  const grid = importCover();
  const gridSha = sha256(grid);
  const store = temp('store');
  const gridPath = putAsset(store, grid);
  const drawn = temp('drawn');
  const thematicOut = join(drawn, 'thematic-grid.png');
  const [thematic] = render('raster', [{ out: thematicOut, doc: thematicFigure(gridSha), look: LOOK2D, t: 0, view: { zoom: THEMATIC_ZOOM }, store }]);
  none(glyphsOffPage(thematic!, THEMATIC_PAGE), "the thematic grid's key lies inside its page");
  const [draped, spikes] = gpu(drawn, [
    view3d({ doc: writeJson(drawn, 'draped', drapedScene(gridSha, { sun: DRAPE_SUN, cam: VIEW })), look: look3d(), size: VIEW.size, assets: { [gridSha]: gridPath } }),
    view3d({ doc: writeJson(drawn, 'spikes', peopleSpikesDoc()), look: look3d(), size: VIEW.size }),
  ]);
  return {
    'thematic-grid.png': readFileSync(thematicOut),
    'draped-plate.png': finalFrame(drawn, draped!, 'the grid draped on the cone plate'),
    'spike-map.png': finalFrame(drawn, spikes!, 'the spike map with its key'),
  };
}

describe(`${AC[9]} the thematic grid with a hole, the grid draped on a plate and the spike map with its key, and the one taste call on them`, () => {
  it(`${AC[9]} the check run draws the three pictures from the fixture documents through the canvas's own frames, each with its whole subject in frame, and the recorded call on exactly those says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    requireMetal();
    none(outOfFrame(VIEW, drapedPoints(), MARGIN), 'the draped plate and its grid lie inside the frame');
    none(outOfFrame(VIEW, spikePoints(), MARGIN), "every place's spike and the plate it stands on lie inside the frame");
    none(outOfFrame(VIEW, keyPoints(), KEY_MARGIN), "the key's reference spikes lie inside the frame with room for their labels");

    const pictures = drawPictures();
    mkdirSync(OUT, { recursive: true });
    const hashes = Object.fromEntries(NAMES.map((name) => {
      writeFileSync(join(OUT, name), pictures[name]);
      return [name, sha256(pictures[name])];
    })) as Record<Name, string>;
    const listed = NAMES.map((name) => `  target/acceptance/${FOLDER}/${name}  ${hashes[name]}`).join('\n');
    console.log(`${AC[9]}: the check run's pictures:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them in the session\n${listed}\nand record the answer in tests/acceptance/${FOLDER}/TASTE.json (README: The taste call)`);
    const call = obj(JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue, 'TASTE.json');
    expect([call['issue'], call['criterion']], 'TASTE.json names this criterion').toEqual([1371, CRITERION]);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(String(call['who'] ?? '').trim(), 'TASTE.json: who made the call').not.toBe('');
    expect(Number.isNaN(Date.parse(String(call['when']))), 'TASTE.json: when, an ISO 8601 time').toBe(false);
    const recorded = obj(call['screenshots'], 'TASTE.json: screenshots');
    expect(Object.keys(recorded).sort(), 'TASTE.json: screenshots names the three pictures').toEqual([...NAMES].sort());
    const other = NAMES.filter((name) => recorded[name] !== hashes[name]);
    if (other.length) inconclusive(`the recorded call (${String(call['who'])}, ${String(call['when'])}) was made on other pictures: ${other.map((name) => `${name} recorded ${String(recorded[name])}, drawn ${hashes[name]}`).join('; ')}`);
    expect(call['verdict'], `the taste call (${String(call['who'])}, ${String(call['when'])}) says they don't look right: ${String(call['note'] ?? '')}`).toBe('looks_right');
  }, TIMEOUT);
});
