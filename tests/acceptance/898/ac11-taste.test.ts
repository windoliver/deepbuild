import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { frameAt, framesOf, look, readNamed, requireGpu, runGpu, useBins, view3d, writeJson, type Cam } from '../506/helpers.ts';
import { globe, gridDoc, routeDoc, squaresDoc } from './fixtures.ts';
import { AC, LOOK, REALM_OVER_KEY_BORDERS, REPO, TIMEOUT, ZOOM_BUCKETS, accepted, answers, inconclusive, land, obj, putShapes, realms, sha256, shapesAsset, useDir, useRender, type JsonObject, type JsonValue } from './helpers.ts';
import { mesh, provinces, shapeBytes, twoSquares } from './shapes.ts';

const render = useRender();
const bins = useBins(['deep-gpu']);
const dir = useDir();
const OUT = join(REPO, 'target', 'acceptance', '898');
const TASTE = join(REPO, 'tests', 'acceptance', '898', 'TASTE.json');
const NAMES = ['great-circle.png', ...ZOOM_BUCKETS.map((z) => `squares-${z}x.png`), 'grid-period-1.png', 'grid-period-2.png', 'sphere.png'];
const SPHERE_CAM: Cam = { kind: 'perspective', position: [2, 1.4, 4], target: [0, 0, 0], fov: 30, size: [960, 720] };

function drawPictures(): void {
  mkdirSync(OUT, { recursive: true });
  const store = dir();
  const squares = putShapes(store, shapeBytes(twoSquares({ wobble: true })));
  const grid = putShapes(store, shapeBytes(provinces()));
  const drawings: [string, JsonObject, number][] = [
    ['great-circle.png', routeDoc(), 2],
    ...ZOOM_BUCKETS.map((z): [string, JsonObject, number] => [`squares-${z}x.png`, squaresDoc(squares, { borders: REALM_OVER_KEY_BORDERS }), z]),
    ...[1, 2].map((period): [string, JsonObject, number] => [`grid-period-${period}.png`, gridDoc(grid, { period, borders: REALM_OVER_KEY_BORDERS }), 4]),
  ];
  const replies = answers(render(), 'raster', drawings.map(([name, doc, zoom]) => ({ out: join(OUT, name), doc, look: LOOK, t: 0, view: { zoom }, store })));
  replies.forEach((reply, i) => accepted(reply, drawings[i]![0]));

  const cells = putShapes(store, shapeBytes(mesh({ columns: 12, rows: 4, west: -180, south: -60, cell: 30, steps: 10 })));
  const document = globe('A globe of cells', SPHERE_CAM, { sphere: { radius: 1 } }, { realms: realms('beacon', 'tint'), land: land() }, shapesAsset(cells));
  const [reply] = runGpu(bins('deep-gpu'), store, [view3d({ doc: writeJson(store, 'sphere.json', document), look: look(), size: SPHERE_CAM.size, assets: { [cells]: join(store, cells) } })]);
  const frame = frameAt(framesOf(reply!, 'the 1 m sphere'), 0, 'the 1 m sphere');
  writeFileSync(join(OUT, 'sphere.png'), readNamed(store, frame.final, 'png', 'the 1 m sphere'));
}

describe(`${AC[11]} the check run's pictures and the one taste call on them`, () => {
  it(`${AC[11]} the check run draws the twelve pictures from the canvas's own frames, and the recorded call on exactly those says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    requireGpu();
    drawPictures();
    const hashes = Object.fromEntries(NAMES.map((name) => [name, sha256(readFileSync(join(OUT, name)))]));
    const listed = NAMES.map((name) => `  target/acceptance/898/${name}  ${hashes[name]}`).join('\n');
    console.log(`${AC[11]}: the check run's pictures:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them in the session\n${listed}\nand record the answer in tests/acceptance/898/TASTE.json (README: The taste call)`);
    const call = obj(JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue, 'TASTE.json');
    expect([call['issue'], call['criterion']], 'TASTE.json names this criterion').toEqual([898, '#898.c73eeb4c']);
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
