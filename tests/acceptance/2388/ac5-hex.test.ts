import { beforeAll, describe, expect, it } from 'vitest';
import { HEX_FLAT, HEX_POINTY, SKEWED, SWAPPED_FIRST, TURNED } from './fixtures.ts';
import { AC, TIMEOUT, centerOf, fragmentSets, importDone, importRefused, must, namesCell, near, openWorld, plantRefusal, setNamed, show, type World } from './helpers.ts';

let w: World | string;
beforeAll(async () => { w = await openWorld(); }, TIMEOUT);

describe(`${AC[5]} A hexagonal map with tiles [60, 60], side length 30, rows staggered and odd rows shifted comes in pointy, odd, with cell [60, 60], the file's cell (1, 1) centered at (90, 45). One with tiles [18, 12], side length 6, columns staggered and odd columns shifted comes in flat, odd, with cell [16, 12] and draw: [18, 12], the file's cell (1, 0) centered at (12, 6). A planted importer that reads the stagger axis the other way fails, naming the first cell. A cell turned 120° and a skewed map each fail the job, naming the cell and the layout`, () => {
  it('hex-pointy.tmx comes in pointy, odd, cell [60, 60] with (1, 1) at (90, 45); hex-flat.tmx flat, odd, cell [16, 12], draw [18, 12] with (1, 0) at (12, 6)', async () => {
    const world = must(w, 'a hub with the import kind\'s tilemap tool');
    for (const [file, want] of [['hex-pointy.tmx', HEX_POINTY], ['hex-flat.tmx', HEX_FLAT]] as const) {
      const set = must(setNamed(must(fragmentSets(world, await importDone(world, file)), 'the fragment\'s sets').sets, 'board'), 'the board set');
      console.log(`${AC[5]} ${file}: grid ${show(set.grid)}, draw ${show(set.atlas['draw'])}`);
      expect(set.grid['shape'], `${file} is on a hex grid`).toBe('hex');
      expect(set.grid['hex'], `${file}'s hex is ${want.orient}, ${want.offset}`).toMatchObject({ orient: want.orient, offset: want.offset });
      expect(set.grid['cell'], `${file}'s cell`).toEqual([...want.cell]);
      if ('draw' in want) expect(set.atlas['draw'], `${file}'s draw`).toEqual([...want.draw]);
      expect(set.rows.length, `${file}'s nine cells are nine rows`).toBe(9);
      expect(set.rows.some((r) => r.cx === want.file[0] && r.cy === want.file[1]), `${file} keeps the file's (${want.file.join(', ')})`).toBe(true);
      const c = centerOf(set.grid, want.file[0], want.file[1]);
      console.log(`${AC[5]} ${file}: (${want.file.join(', ')}) centered at (${c.join(', ')}), want (${want.center.join(', ')})`);
      expect(near(c, want.center), `${file}'s (${want.file.join(', ')}) is centered at (${want.center.join(', ')})`).toBe(true);
    }
  }, TIMEOUT);

  it('hex-turned.tmx fails the job naming its first turned cell, (2, 1), and skewed.tmx naming its layout, each with nothing written', async () => {
    const world = must(w, 'a hub with the import kind\'s tilemap tool');
    const turned = await importRefused(world, 'hex-turned.tmx');
    console.log(`${AC[5]} hex-turned.tmx: ${turned}`);
    expect(namesCell(turned, TURNED[0]!.cx, TURNED[0]!.cy), `the reason names (${TURNED[0]!.cx}, ${TURNED[0]!.cy}): ${show(turned, 600)}`).toBe(true);
    const skewed = await importRefused(world, 'skewed.tmx');
    console.log(`${AC[5]} skewed.tmx: ${skewed}`);
    expect(skewed.includes(SKEWED), `the reason names the layout ${SKEWED}: ${show(skewed, 600)}`).toBe(true);
  }, TIMEOUT);

  it('planted swaps_stagger_axis: runs-as-is qualifies and is listed; the importer reading the stagger axis the other way fails the kind\'s qualification naming the first cell, (1, 0), and isn\'t listed', async () => {
    const world = must(w, 'a hub with the import kind\'s tilemap tool');
    const text = await plantRefusal(world, 'swaps_stagger_axis');
    expect(namesCell(text, SWAPPED_FIRST.cx, SWAPPED_FIRST.cy), `the refusal names (${SWAPPED_FIRST.cx}, ${SWAPPED_FIRST.cy}): ${text.slice(-1200)}`).toBe(true);
  }, TIMEOUT);
});
