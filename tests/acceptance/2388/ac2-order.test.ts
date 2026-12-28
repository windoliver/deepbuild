import { beforeAll, describe, expect, it } from 'vitest';
import { KEYED, ORDER_FIRST, orderCells } from './fixtures.ts';
import { AC, TIMEOUT, atlasOf, cellDiffersFromTile, cellsDiffer, fragmentSets, importDone, jsonOutput, must, namesCell, openWorld, outputsOf, plantRefusal, rowsOf, setNamed, sha256, show, tablesOf, type World } from './helpers.ts';

let w: World | string;
beforeAll(async () => { w = await openWorld(); }, TIMEOUT);

describe(`${AC[2]} A map that draws from two tile sets imports to the same tables and atlas hashes with the two listed in either order, and a tile set with a color key comes in with those texels at alpha 0 and the key in converted. A planted importer that keeps the file's numbers gives different tables for the two orders and fails, naming the first cell that differs`, () => {
  it('order-grass-first.tmx and order-stone-first.tmx import to one table hash and one atlas hash, the stone tiles\' ff00ff texels at alpha 0 and the key in converted', async () => {
    const world = must(w, 'a hub with the import kind\'s tilemap tool');
    const a = await importDone(world, 'order-grass-first.tmx');
    const b = await importDone(world, 'order-stone-first.tmx');
    const ta = must(tablesOf(world, a), 'the grass-first tables');
    const tb = must(tablesOf(world, b), 'the stone-first tables');
    const hashes = { grassFirst: sha256(ta.floor ?? ''), stoneFirst: sha256(tb.floor ?? ''), atlasGrassFirst: outputsOf(a)['atlas'], atlasStoneFirst: outputsOf(b)['atlas'] };
    console.log(`${AC[2]} floor tables and atlases by hash: ${show(hashes)}`);
    expect(hashes.stoneFirst, 'one table hash for the two orders').toBe(hashes.grassFirst);
    expect(hashes.atlasStoneFirst, 'one atlas hash for the two orders').toBe(hashes.atlasGrassFirst);
    expect(cellsDiffer(must(rowsOf(ta.floor ?? ''), 'the floor rows'), orderCells()), 'each cell numbers its own tile, one number a tile').toBe('');

    const { fragment, sets } = must(fragmentSets(world, a), 'the fragment\'s sets');
    const floor = must(setNamed(sets, 'floor'), 'the floor set');
    const want = orderCells();
    const stoneRow = floor.rows.find((r) => want.get(`${r.cx},${r.cy}`)?.src.startsWith('stone:'));
    expect(stoneRow, 'a row of the floor set draws a stone tile').toBeDefined();
    const stoneTile = Number(want.get(`${stoneRow!.cx},${stoneRow!.cy}`)!.src.split(':')[1]);
    const atlas = must(atlasOf(world, fragment, floor), 'the floor set\'s atlas');
    expect(cellDiffersFromTile(atlas, floor, stoneRow!.tile, 'stone', stoneTile, true), `(${stoneRow!.cx}, ${stoneRow!.cy})'s atlas cell is stone tile ${stoneTile} with its key texels at alpha 0`).toBe('');

    const report = must(jsonOutput(world, a, 'report'), 'the report');
    const converted = Array.isArray(report['converted']) ? (report['converted'] as unknown[]) : [];
    const entry = converted.map((c) => JSON.stringify(c)).find((c) => c.includes(KEYED.name) && c.toLowerCase().includes(KEYED.key));
    expect(entry, `converted lists the stone tile set's key ${KEYED.key}: ${show(report['converted'])}`).toBeDefined();
  }, TIMEOUT);

  it('planted keeps_file_numbers: runs-as-is qualifies and is listed; the importer keeping the file\'s numbers fails the kind\'s qualification naming the first cell that differs, (3, 1), and isn\'t listed', async () => {
    const world = must(w, 'a hub with the import kind\'s tilemap tool');
    const text = await plantRefusal(world, 'keeps_file_numbers');
    expect(namesCell(text, ORDER_FIRST.cx, ORDER_FIRST.cy), `the refusal names (${ORDER_FIRST.cx}, ${ORDER_FIRST.cy}): ${text.slice(-1200)}`).toBe(true);
  }, TIMEOUT);
});
