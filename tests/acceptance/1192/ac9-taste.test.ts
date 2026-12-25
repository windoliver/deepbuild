import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { frameAt, framesOf, view3d, writeJson } from '../506/helpers.ts';
import { CROWD, LOOK, PICTURE_PAGE, VILLAGE, clusterSet, countLabels, figure, fireRows, globeDoc, gpuLook, heatSet, hexSet, pictureMap, ramp, rawPoints, villageAt, type Eye } from './fixtures.ts';
import { AC, REPO, TIMEOUT, gpu, inconclusive, obj, removeTemps, render, requireMetal, sha256, temp, type JsonObject, type JsonValue } from './helpers.ts';

afterAll(removeTemps);

const OUT = join(REPO, 'target', 'acceptance', '1192');
const TASTE = join(REPO, 'tests', 'acceptance', '1192', 'TASTE.json');
const CRITERION = AC[9].slice(4);
const FILM = 'zoom';
const FILM_FRAMES = 121;
const BATCH = 20;
const settledAt = (bucket: number): number => 2 ** (bucket + 1) * (1 - 2 ** -16);
const FILM_ZOOM = settledAt(4);

const ROWS = fireRows();
const VIEWS: Record<string, JsonObject[]> = {
  points: [rawPoints('fires', ROWS)],
  clusters: [clusterSet('fires', ROWS, {}, 'spot', { column: 'count', scale: 'dots' })],
  bins: [ramp('per_area'), hexSet('fires', ROWS, { grid: { h3: { resolution: 2 } }, value: 'count', per_area: true }, 'per_area')],
  heat: [ramp('density'), heatSet('fires', ROWS, { sigma: { km: 150 } }, 'density')],
};
const dotScale = (uPerPx: number): JsonObject => ({ id: 'dots', kind: 'scale@1', name: 'dots', params: { type: 'log', domain: [1, CROWD], range: [8 * uPerPx, 48 * uPerPx], nice: false } });
const PLANE: [string, string, number, number][] = [['points', 'points', 1, 1], ['clusters-far', 'clusters', settledAt(0), 1], ['clusters-near', 'clusters', settledAt(2), settledAt(2)], ['clusters-close', 'clusters', FILM_ZOOM, FILM_ZOOM], ['bins', 'bins', 1, 1], ['heat', 'heat', 1, 1]];
const GLOBE: [string, string, number][] = [['points', 'points', 3], ['clusters-far', 'clusters', 4], ['clusters-near', 'clusters', 2], ['clusters-close', 'clusters', 1.3], ['bins', 'bins', 3], ['heat', 'heat', 3]];
const NAMES = [...PLANE.map(([name]) => `plane-${name}.png`), ...GLOBE.map(([name]) => `globe-${name}.png`)];

const planeItems = (view: string, zoom: number): JsonObject[] => (view === 'clusters' ? [dotScale(1 / zoom), ...VIEWS[view]!, countLabels('counts', 'fires')] : VIEWS[view]!);
const planeFrame = (out: string, view: string, zoom: number, closeness: number): JsonObject => ({
  out, look: LOOK, t: 0,
  doc: figure(`doc-1192-plane-${view}`, `Fires as ${view} on a plane`, PICTURE_PAGE, [pictureMap(), ...planeItems(view, zoom)], { budget: { class: 'data_view' } }),
  view: { zoom, rect: [villageAt[0] * (1 - 1 / closeness), villageAt[1] * (1 - 1 / closeness), PICTURE_PAGE[0] / closeness, PICTURE_PAGE[1] / closeness] },
});
const globeItems = (view: string): JsonObject[] => (view === 'clusters' ? [dotScale(1), ...VIEWS[view]!] : VIEWS[view]!);

function drawPictures(): Record<string, string> {
  requireMetal();
  mkdirSync(join(OUT, FILM), { recursive: true });
  render('raster', PLANE.map(([name, view, zoom, closeness]) => planeFrame(join(OUT, `plane-${name}.png`), view, zoom, closeness)));
  const out = temp('gpu');
  const globe = gpu(out, GLOBE.map(([name, view, radii]) => {
    const eye: Eye = { lon: VILLAGE[0], lat: VILLAGE[1], radii };
    const doc = globeDoc(`doc-1192-globe-${name}`, `Fires as ${view} on a globe`, eye, globeItems(view), true);
    return view3d({ doc: writeJson(out, `globe-${name}`, doc), look: gpuLook(), size: doc['size'] as [number, number] });
  }));
  GLOBE.forEach(([name], i) => {
    const frame = frameAt(framesOf(globe[i]!, name), 0, name);
    expect(frame.final, `${name}: the final target is written`).toMatch(/^[0-9a-f]{64}$/);
    copyFileSync(join(out, `${frame.final}.png`), join(OUT, `globe-${name}.png`));
  });
  const film = Array.from({ length: FILM_FRAMES }, (_, i) => join(OUT, FILM, `${String(i + 1).padStart(4, '0')}.png`));
  const shots = film.map((path, i) => { const zoom = FILM_ZOOM ** (i / (FILM_FRAMES - 1)); return planeFrame(path, 'clusters', zoom, zoom); });
  for (let i = 0; i < shots.length; i += BATCH) render('raster', shots.slice(i, i + BATCH));
  const frames = film.map((path) => sha256(readFileSync(path)));
  return { ...Object.fromEntries(NAMES.map((name) => [name, sha256(readFileSync(join(OUT, name)))])), [FILM]: sha256(frames.join('\n')) };
}

describe(`${AC[9]} the check run's pictures, its recording and the one taste call on them`, () => {
  it(`${AC[9]} the check run draws 60,000 seeded fire-like points as raw points, clusters at three zooms, H3 bins and heat on a plane and on a globe, and a zoom from the whole earth to one cluster's members, from the canvas's own frames, and the recorded call on exactly those says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    const hashes = drawPictures();
    const names = Object.keys(hashes);
    const listed = names.map((name) => `  target/acceptance/1192/${name}  ${hashes[name]}`).join('\n');
    console.log(`${AC[9]}: the check run's pictures and its recording:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them in the session\n${listed}\nand record the answer in tests/acceptance/1192/TASTE.json (README: The taste call)`);
    const call = obj(JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue, 'TASTE.json');
    expect([call['issue'], call['criterion']], 'TASTE.json names this criterion').toEqual([1192, CRITERION]);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(String(call['who'] ?? '').trim(), 'TASTE.json: who made the call').not.toBe('');
    expect(Number.isNaN(Date.parse(String(call['when']))), 'TASTE.json: when, an ISO 8601 time').toBe(false);
    const recorded = obj(call['screenshots'], 'TASTE.json: screenshots');
    expect(Object.keys(recorded).sort(), 'TASTE.json: screenshots names the pictures and the recording').toEqual([...names].sort());
    const other = names.filter((name) => recorded[name] !== hashes[name]);
    if (other.length) inconclusive(`the recorded call was made on other pictures: ${other.join(', ')} differ from this run's`);
    expect(call['verdict'], `the taste call says they don't look right: ${String(call['note'] ?? '')}`).toBe('looks_right');
  }, TIMEOUT);
});
