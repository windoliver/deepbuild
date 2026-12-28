import { beforeAll, describe, expect, it } from 'vitest';
import { CORNER, chunkCells } from './fixtures.ts';
import { AC, TIMEOUT, cellsDiffer, importDone, must, namesCell, openWorld, plantRefusal, rowsOf, sha256, tablesOf, type World } from './helpers.ts';

let w: World | string;
beforeAll(async () => { w = await openWorld(); }, TIMEOUT);

describe(`${AC[3]} A map with no fixed size whose chunks start at (−16, −16) and (0, 0) imports the cell at (−1, −1) at (−1, −1). A planted importer that moves the map's corner to (0, 0) fails, naming that cell`, () => {
  it('chunks.tmx imports a row a cell its chunks give a tile, the cell at (−1, −1) at (−1, −1)', async () => {
    const world = must(w, 'a hub with the import kind\'s tilemap tool');
    const tables = must(tablesOf(world, await importDone(world, 'chunks.tmx')), 'its tables by layer');
    const rows = must(rowsOf(tables.field ?? ''), 'the field layer\'s rows');
    console.log(`${AC[3]} chunks.tmx field table ${sha256(tables.field ?? '')}, ${rows.length} rows, (−1, −1): ${JSON.stringify(rows.find((r) => r.cx === CORNER.cx && r.cy === CORNER.cy))}`);
    expect(rows.some((r) => r.cx === CORNER.cx && r.cy === CORNER.cy), 'a row at (−1, −1)').toBe(true);
    expect(cellsDiffer(rows, chunkCells()), 'every cell at its own coordinates').toBe('');
  }, TIMEOUT);

  it('planted moves_corner_to_origin: runs-as-is qualifies and is listed; the importer moving the corner to (0, 0) fails the kind\'s qualification naming (−1, −1), and isn\'t listed', async () => {
    const world = must(w, 'a hub with the import kind\'s tilemap tool');
    const text = await plantRefusal(world, 'moves_corner_to_origin');
    expect(namesCell(text, CORNER.cx, CORNER.cy), `the refusal names (−1, −1): ${text.slice(-1200)}`).toBe(true);
  }, TIMEOUT);
});
