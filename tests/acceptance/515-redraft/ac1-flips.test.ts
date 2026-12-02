import { beforeAll, describe, expect, it } from 'vitest';
import { FIRST_FLIPPED, FIRST_MISSING, LAYERS, MISSING_SIZE, TILESETS, expectedTable, flipsMap, missingMap, tilesetImage } from './fixtures.ts';
import { AC, TIMEOUT, done, firstCellDiff, kept, layerTables, namesCell, openWorld, plant, readGrid, refusalOf, runMap, said, show, word, type World } from './helpers.ts';

let w: World | string;
beforeAll(async () => { w = await openWorld(); }, TIMEOUT);
const must = <T>(v: T | string, what: string): T => { expect(typeof v === 'string' ? v : '', what).toBe(''); return v as T; };
const images = () => ({ 'ground.png': tilesetImage(TILESETS[0]!), 'props.png': tilesetImage(TILESETS[1]!) });

describe(`${AC[1]} the 40 × 30 two-layer map's tables cell for cell; a planted importer that drops flip bits fails naming the first flipped cell; a missing tileset image fails naming the tile with nothing written`, () => {
  it('imports flips.tmx to one table per layer equal to the fixture\'s i32 cells with their flip and turn bits, and refuses missing.tmx naming tile 19 with the store unchanged', async () => {
    const world = must(w, 'a hub with the import kind\'s tilemap tool');
    const ran = must(await runMap(world, { name: 'flips.tmx', bytes: flipsMap() }, images()), 'a reply');
    expect(done(ran.outcome), `the import is done: ${ran.outcome.text.slice(0, 900)}`).toBe(true);
    const tables = must(layerTables(world, ran.outcome), 'its tables by layer');
    expect(Object.keys(tables).sort(), 'one table for each of the two layers').toEqual([...LAYERS].sort());
    for (const layer of LAYERS) {
      const got = must(readGrid(tables[layer]!.bytes), `the ${layer} table as cells`);
      expect(firstCellDiff(got, expectedTable(layer), layer), `the ${layer} table cell for cell`).toBe('');
    }
    const before = kept(world);
    const missing = must(await runMap(world, { name: 'missing.tmx', bytes: missingMap() }, { 'ground.png': tilesetImage(TILESETS[0]!) }), 'a reply');
    const r = refusalOf(missing.outcome);
    expect(r.refused, `the map whose tileset image is missing isn't imported: ${missing.outcome.text.slice(0, 600)}`).toBe(true);
    expect(r.outputs, 'it returns no output').toBe(0);
    const tile = word(r.reason, FIRST_MISSING.gid) || namesCell(r.reason, FIRST_MISSING.layer as never, FIRST_MISSING.cx, FIRST_MISSING.cy, MISSING_SIZE.w);
    expect(tile, `the reason names the tile: gid ${FIRST_MISSING.gid}, or ${FIRST_MISSING.layer} (${FIRST_MISSING.cx}, ${FIRST_MISSING.cy}): ${show(r.reason, 600)}`).toBe(true);
    expect(kept(world), 'nothing was written to the evidence store').toEqual(before);
  }, TIMEOUT);

  it('planted drops_flip_bits: runs-as-is qualifies and is listed; the importer that drops flip bits fails the kind\'s qualification naming ground (13, 5) and isn\'t listed', async () => {
    const world = must(w, 'a hub with the import kind\'s tilemap tool');
    const p = await plant(world, 'drops_flip_bits');
    expect(p.problem).toBe('');
    expect(p.control?.code, `the right importer through the planted entry installs: ${said(p.control).slice(-800)}`).toBe(0);
    expect(p.controlListed, 'and deep_job lists it').toBe(true);
    expect(p.install?.code, `the planted importer is refused at install: ${said(p.install).slice(-800)}`).not.toBe(0);
    const text = said(p.install);
    expect(namesCell(text, FIRST_FLIPPED.layer, FIRST_FLIPPED.cx, FIRST_FLIPPED.cy), `the refusal names the first flipped cell, ${FIRST_FLIPPED.layer} (${FIRST_FLIPPED.cx}, ${FIRST_FLIPPED.cy}): ${text.slice(-1200)}`).toBe(true);
    expect(p.listed, 'and deep_job doesn\'t list it').not.toContain(p.tool);
  }, TIMEOUT);
});
