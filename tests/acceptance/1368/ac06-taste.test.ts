import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { CONE_GRID, LOOK, PLATE_LOOK, PLATE_VIEW, bumps, cone, geotiff, plateDoc, reading, sheetDoc, type Drawn } from './fixtures.ts';
import { AC, REPO, TIMEOUT, contourBuild, gpuView, inconclusive, obj, rasters, removeDirs, sha256, tempDir, type JsonValue } from './helpers.ts';
import { contoursOf } from './shapes.ts';

afterAll(removeDirs);

const OUT = join(REPO, 'target', 'acceptance', '1368');
const TASTE = join(REPO, 'tests', 'acceptance', '1368', 'TASTE.json');
const NAMES = ['bumps-sheet.png', 'cone-sheet.png', 'cone-plate.png'];
const CONE_INTERVAL = 250;

const drawnOf = (shapes: Buffer, what: string): Drawn[] => contoursOf(shapes, what).map((l) => ({ points: l.points, index: l.index }));

function drawPictures(): void {
  mkdirSync(OUT, { recursive: true });
  const r = reading();
  const bumpLines = drawnOf(contourBuild(geotiff(bumps(r)), r.interval, 'the bumps').shapes, 'the bumps');
  const coneLines = drawnOf(contourBuild(geotiff(cone(true)), CONE_INTERVAL, 'the holed cone').shapes, 'the holed cone');
  const store = tempDir();
  rasters([
    { out: join(OUT, 'bumps-sheet.png'), doc: sheetDoc('doc-1368-bumps-sheet', r.generator.grid, bumpLines, [960, 640], 6.5), look: LOOK, t: 0, view: { zoom: 1 }, store },
    { out: join(OUT, 'cone-sheet.png'), doc: sheetDoc('doc-1368-cone-sheet', CONE_GRID, coneLines, [640, 640], 1.35), look: LOOK, t: 0, view: { zoom: 1 }, store },
  ]);
  const scratch = tempDir();
  const doc = join(scratch, 'cone-plate.json');
  writeFileSync(doc, JSON.stringify(plateDoc(coneLines)));
  copyFileSync(gpuView(scratch, { doc, look: PLATE_LOOK, size: PLATE_VIEW, assets: {} }, 'the contours draped on the cone plate'), join(OUT, 'cone-plate.png'));
}

describe(`${AC[6]} the check run's pictures and the one taste call on them`, () => {
  it(`${AC[6]} the check run draws the bumps and the holed cone's contours on a 2D sheet and the holed cone's draped on a terrain plate from the fixture documents, and the recorded call on exactly those says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    if (process.platform !== 'darwin') inconclusive(`the draped picture is drawn on macOS's Metal device; this is ${process.platform}`);
    drawPictures();
    const hashes = Object.fromEntries(NAMES.map((name) => [name, sha256(readFileSync(join(OUT, name)))]));
    const listed = NAMES.map((name) => `  target/acceptance/1368/${name}  ${hashes[name]}`).join('\n');
    console.log(`${AC[6]}: the check run's pictures:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them in the session\n${listed}\nand record the answer in tests/acceptance/1368/TASTE.json (README: The taste call)`);
    const call = obj(JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue, 'TASTE.json');
    expect([call['issue'], call['criterion']], 'TASTE.json names this criterion').toEqual([1368, '#1368.209950c7']);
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
