import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { frameAt, framesOf, view3d, writeJson } from '../506/helpers.ts';
import { ASKEW, LOOK2D, coverFigure, drapedScene, importCover, look3d, spikeScene } from './fixtures.ts';
import { AC, REPO, TIMEOUT, gpu, inconclusive, obj, putAsset, removeTemps, render, requireMetal, sha256, temp, type JsonValue } from './helpers.ts';

afterAll(removeTemps);

const OUT = join(REPO, 'target', 'acceptance', '1371');
const TASTE = join(REPO, 'tests', 'acceptance', '1371', 'TASTE.json');
const NAMES = ['thematic-grid.png', 'draped-plate.png', 'spike-map.png'];
const CRITERION = '#1371.5b3f5aee';

function drawPictures(): void {
  requireMetal();
  mkdirSync(OUT, { recursive: true });
  const bytes = importCover();
  const sha = sha256(bytes);
  const store = temp('store');
  const path = putAsset(store, bytes);
  render('raster', [{ out: join(OUT, NAMES[0]!), doc: coverFigure(sha), look: LOOK2D, t: 0, view: { zoom: 4 }, store }]);
  const out = temp('gpu');
  const scenes: [string, string][] = [
    [NAMES[1]!, writeJson(out, 'draped', drapedScene(sha, { sun: 45, cam: ASKEW }))],
    [NAMES[2]!, writeJson(out, 'spikes', spikeScene('doc-1371-spike-map', { scale: 'linear', clamp: true, key: true }))],
  ];
  const replies = gpu(out, scenes.map(([, doc]) => view3d({ doc, look: look3d(), size: ASKEW.size, assets: { [sha]: path } })));
  scenes.forEach(([name], i) => {
    const frame = frameAt(framesOf(replies[i]!, name), 0, name);
    expect(frame.final, `${name}: the final target is written`).toMatch(/^[0-9a-f]{64}$/);
    copyFileSync(join(out, `${frame.final}.png`), join(OUT, name));
  });
}

describe(`${AC[9]} the check run's pictures and the one taste call on them`, () => {
  it(`${AC[9]} the check run draws a thematic grid with a hole, the grid draped on a plate and a spike map with its key from the canvas's own frames, and the recorded call on exactly those says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    drawPictures();
    const hashes = Object.fromEntries(NAMES.map((name) => [name, sha256(readFileSync(join(OUT, name)))]));
    const listed = NAMES.map((name) => `  target/acceptance/1371/${name}  ${hashes[name]}`).join('\n');
    console.log(`${AC[9]}: the check run's pictures:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them in the session\n${listed}\nand record the answer in tests/acceptance/1371/TASTE.json (README: The taste call)`);
    const call = obj(JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue, 'TASTE.json');
    expect([call['issue'], call['criterion']], 'TASTE.json names this criterion').toEqual([1371, CRITERION]);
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
