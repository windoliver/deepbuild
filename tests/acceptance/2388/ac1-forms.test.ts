import { beforeAll, describe, expect, it } from 'vitest';
import { FORMS, FORMS_FIRST, formsCells } from './fixtures.ts';
import { AC, TIMEOUT, cellsDiffer, importDone, importRefused, must, namesCell, openWorld, plantRefusal, rowsOf, sha256, show, tablesOf, word, type World } from './helpers.ts';

let w: World | string;
beforeAll(async () => { w = await openWorld(); }, TIMEOUT);

describe(`${AC[1]} One 40 × 30 layer stored six ways (an element a cell, comma-separated, and base64 raw, gzip, zlib and Zstandard) imports to six tables with one hash. A planted importer that reads base64 numbers high byte first fails, naming the first cell. A layer whose compression is named lz4 fails the job, naming it, with nothing written`, () => {
  it('forms.tmx imports its six layers to six tables with one hash, holding every cell with its flip bits; lz4.tmx fails naming lz4 with the store unchanged', async () => {
    const world = must(w, 'a hub with the import kind\'s tilemap tool');
    const tables = must(tablesOf(world, await importDone(world, 'forms.tmx')), 'its tables by layer');
    expect(Object.keys(tables).sort(), 'a table for each stored form').toEqual([...FORMS].sort());
    const hashes = Object.fromEntries(FORMS.map((f) => [f, sha256(tables[f]!)]));
    console.log(`${AC[1]} forms.tmx tables by hash: ${show(hashes, 2000)}`);
    expect(new Set(Object.values(hashes)).size, `six tables with one hash: ${show(hashes, 2000)}`).toBe(1);
    expect(cellsDiffer(must(rowsOf(tables.csv!), 'the csv layer\'s rows'), formsCells()), 'the table holds every cell of the map with its flip bits').toBe('');
    const reason = await importRefused(world, 'lz4.tmx');
    console.log(`${AC[1]} lz4.tmx: ${reason}`);
    expect(word(reason, 'lz4'), `the reason names lz4: ${show(reason, 600)}`).toBe(true);
  }, TIMEOUT);

  it('planted base64_high_byte_first: runs-as-is qualifies and is listed; the importer reading base64 numbers high byte first fails the kind\'s qualification naming the first cell, (17, 3), and isn\'t listed', async () => {
    const world = must(w, 'a hub with the import kind\'s tilemap tool');
    const text = await plantRefusal(world, 'base64_high_byte_first');
    expect(namesCell(text, FORMS_FIRST.cx, FORMS_FIRST.cy), `the refusal names the first cell, (${FORMS_FIRST.cx}, ${FORMS_FIRST.cy}): ${text.slice(-1200)}`).toBe(true);
  }, TIMEOUT);
});
