import { beforeAll, describe, expect, it } from 'vitest';
import { FLIP_H, FLIP_V, STAGGER_EVEN, STAGGER_ODD } from './fixtures.ts';
import { AC, TIMEOUT, centerOf, fragmentSets, importDone, must, namesCell, near, openWorld, plantRefusal, rowsOf, setNamed, show, tablesOf, type World } from './helpers.ts';

let w: World | string;
beforeAll(async () => { w = await openWorld(); }, TIMEOUT);

type Placed = { readonly file: readonly number[]; readonly flips: number; readonly cell: readonly number[]; readonly center: readonly number[] };
const fragmentFlip = (raw: number): number => ((raw & FLIP_H) ? 1 : 0) | ((raw & FLIP_V) ? 2 : 0);

async function placesEach(world: World, file: string, want: readonly Placed[]): Promise<void> {
  const o = await importDone(world, file);
  const rows = must(rowsOf(must(tablesOf(world, o), 'its tables').ground ?? ''), 'the ground layer\'s rows');
  const set = must(setNamed(must(fragmentSets(world, o), 'the fragment\'s sets').sets, 'ground'), 'the ground set');
  expect(set.grid['shape'], `the set is on the isometric grid: ${show(set.grid)}`).toBe('isometric');
  expect(set.grid['cell'], 'its cell is the tiles\' [64, 32]').toEqual([64, 32]);
  for (const p of want) {
    const inTable = rows.filter((r) => ((r.cell >>> 28) & 0xc) === p.flips >>> 28);
    expect(inTable.map((r) => [r.cx, r.cy]), `${file}: the file's (${p.file.join(', ')}) is the table's (${p.cell.join(', ')})`).toEqual([[...p.cell]]);
    const inSet = set.rows.filter((r) => (r.flip & 3) === fragmentFlip(p.flips));
    expect(inSet.map((r) => [r.cx, r.cy]), `${file}: the file's (${p.file.join(', ')}) is the set's (${p.cell.join(', ')})`).toEqual([[...p.cell]]);
    const c = centerOf(set.grid, inSet[0]!.cx, inSet[0]!.cy);
    console.log(`${AC[4]} ${file}: the file's (${p.file.join(', ')}) → (${inSet[0]!.cx}, ${inSet[0]!.cy}), center (${c.join(', ')}), want (${p.center.join(', ')})`);
    expect(near(c, p.center), `its center (${c.join(', ')}) is (${p.center.join(', ')}) within 1e-9 u`).toBe(true);
  }
}

describe(`${AC[4]} A staggered isometric map with tiles [64, 32], rows staggered and odd rows shifted: the file's cells (0, 0), (0, 1), (1, 1) and (0, 2) become (0, 0), (1, 0), (2, −1) and (1, 1), whose centers are (0, 0), (32, 16), (96, 16) and (0, 32), each within 1e-9 u. With even rows shifted, the file's (0, 1) becomes (0, 1), at (−32, 16). A planted importer that reads the map as a square one fails, naming the file's cell (0, 1)`, () => {
  it('stagger-odd.tmx places the file\'s four cells at (0, 0), (1, 0), (2, −1) and (1, 1) on the isometric grid, centered at (0, 0), (32, 16), (96, 16) and (0, 32)', async () => {
    await placesEach(must(w, 'a hub with the import kind\'s tilemap tool'), 'stagger-odd.tmx', STAGGER_ODD);
  }, TIMEOUT);

  it('stagger-even.tmx places the file\'s (0, 1) at (0, 1), centered at (−32, 16)', async () => {
    await placesEach(must(w, 'a hub with the import kind\'s tilemap tool'), 'stagger-even.tmx', STAGGER_EVEN);
  }, TIMEOUT);

  it('planted reads_stagger_as_square: runs-as-is qualifies and is listed; the importer reading the map as a square one fails the kind\'s qualification naming the file\'s cell (0, 1), and isn\'t listed', async () => {
    const world = must(w, 'a hub with the import kind\'s tilemap tool');
    const text = await plantRefusal(world, 'reads_stagger_as_square');
    expect(namesCell(text, 0, 1), `the refusal names (0, 1): ${text.slice(-1200)}`).toBe(true);
  }, TIMEOUT);
});
