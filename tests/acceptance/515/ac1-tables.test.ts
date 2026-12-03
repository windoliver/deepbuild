import { beforeAll, describe, expect, it } from 'vitest';
import { expectedCells, FIRST_FLIPPED, LAYERS, MISSING_TILE } from './fixtures.ts';
import { AC, brief, firstCellDiff, importLayer, importMissing, kept, openWorld, outputOf, plant, refusalOf, said, tableCells, TIMEOUT, type World } from './helpers.ts';

let w: World | string;
beforeAll(async () => { w = await openWorld(); }, TIMEOUT);
const must = <T>(v: T | string, what: string): T => { expect(typeof v === 'string' ? v : '', what).toBe(''); return v as T; };
const namesCell = (text: string, cx: number, cy: number): boolean => new RegExp(`\\(\\s*${cx}\\s*,\\s*${cy}\\s*\\)`).test(text);

describe(`${AC[1]} the 40 x 30 two-layer map's tables cell for cell, a planted importer that drops flip bits refused, and a missing tileset image refused naming the tile`, () => {
  it('each layer of the map imports to a table whose cells, flip and turn bits included, equal the fixture\'s expected table', async () => {
    const world = must(w, 'a hub with the import kind\'s tilemap tool');
    for (const layer of LAYERS) {
      const ran = must(await importLayer(world, layer), `a reply for ${layer}`);
      const table = must(outputOf(world, ran.outcome, 'table'), `${layer}'s table`);
      const cells = must(tableCells(table.bytes), `${layer}'s table as cx, cy and cell`);
      expect(firstCellDiff(cells, expectedCells(layer)), `${layer}'s cells equal the fixture's`).toBe('');
    }
  }, TIMEOUT);

  it('planted drops_flip_bits: runs-as-is qualifies and is listed; the importer that drops flip bits fails the kind\'s qualification naming the first flipped cell, and isn\'t listed', async () => {
    const world = must(w, 'a hub with the import kind\'s tilemap tool');
    const p = await plant(world, 'drops_flip_bits');
    expect(p.problem).toBe('');
    expect(p.control?.code, `the right importer through the planted entry installs: ${said(p.control).slice(-800)}`).toBe(0);
    expect(p.controlListed, 'and deep_job lists it').toBe(true);
    expect(p.install?.code, `the planted importer is refused at install: ${said(p.install).slice(-800)}`).not.toBe(0);
    expect(namesCell(said(p.install), FIRST_FLIPPED.cx, FIRST_FLIPPED.cy) && said(p.install).includes(FIRST_FLIPPED.layer), `the refusal names the first flipped cell, ${FIRST_FLIPPED.layer} (${FIRST_FLIPPED.cx}, ${FIRST_FLIPPED.cy}): ${said(p.install).slice(-800)}`).toBe(true);
    expect(p.listed, 'and deep_job doesn\'t list it').not.toContain(p.tool);
  }, TIMEOUT);

  it('a map whose tileset image is missing is stopped naming the tile, and the evidence store is as it was', async () => {
    const world = must(w, 'a hub with the import kind\'s tilemap tool');
    const before = kept(world);
    const ran = must(await importMissing(world), 'a reply');
    const r = refusalOf(ran.outcome);
    expect(r.stopped, `the import is refused or failed: ${brief(ran.outcome.value)}`).toBe(true);
    const named = namesCell(r.reason, MISSING_TILE.cx, MISSING_TILE.cy) || new RegExp(`tile[^0-9]{1,6}(${MISSING_TILE.id}|${MISSING_TILE.gid})([^0-9]|$)`).test(r.reason);
    expect(named, `the reason names the tile: ${r.reason}`).toBe(true);
    expect(r.outputs, 'no output').toBe(0);
    expect(kept(world), 'nothing written to the evidence store').toEqual(before);
  }, TIMEOUT);
});
