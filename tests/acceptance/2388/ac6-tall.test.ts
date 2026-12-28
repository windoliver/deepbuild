import { beforeAll, describe, expect, it } from 'vitest';
import { MIXED, TALL_ISO, TALL_OFFSET, TALL_SQUARE } from './fixtures.ts';
import { AC, TIMEOUT, boxOf, centerOf, fragmentSets, importDone, importRefused, must, near, openWorld, plantRefusal, setNamed, show, word, type MarkSet, type World } from './helpers.ts';

let w: World | string;
beforeAll(async () => { w = await openWorld(); }, TIMEOUT);

type Tall = { readonly set: string; readonly draw: readonly number[]; readonly anchor: readonly number[]; readonly grid: readonly number[]; readonly cell: readonly number[]; readonly offset?: readonly number[] };
function drawnWhereTheFileDrawsIt(set: MarkSet, t: Tall): void {
  expect(set.grid['cell'], `${t.set}'s grid cell`).toEqual([...t.grid]);
  expect(set.atlas['draw'], `${t.set}'s draw`).toEqual([...t.draw]);
  expect(set.atlas['anchor'], `${t.set}'s anchor`).toEqual([...t.anchor]);
  const [x, y] = centerOf(set.grid, t.cell[0]!, t.cell[1]!);
  const [ox, oy] = t.offset ?? [0, 0];
  const left = x - t.grid[0]! / 2 + ox!;
  const bottom = y + t.grid[1]! / 2 + oy!;
  const file = [left, bottom - t.draw[1]!, left + t.draw[0]!, bottom];
  const box = boxOf(set, t.cell[0]!, t.cell[1]!);
  console.log(`${AC[6]} ${t.set} (${t.cell.join(', ')}): box ${show(box)}, the file draws it at ${show(file)}`);
  expect(near(box, file), `${t.set} (${t.cell.join(', ')})'s box ${show(box)} is where the file draws it, ${show(file)}`).toBe(true);
}

describe(`${AC[6]} An isometric map with tiles [64, 32] and a tile set of 64 × 64 tiles comes in with draw: [64, 64] and anchor: [0.5, 0.75]; a square map with tiles [16, 16] and a tile set of 16 × 32 tiles with draw: [16, 32] and anchor: [0.5, 0.75], and with a drawing offset of 8 px down, anchor: [0.5, 0.5]. A layer that draws both 16 × 32 and 32 × 32 tiles on that map fails the job, naming the layer and both sizes. A planted importer that leaves draw out fails, naming the set`, () => {
  it('tall-iso.tmx\'s walls come in with draw [64, 64] and anchor [0.5, 0.75]; tall-square.tmx\'s trees with draw [16, 32] and anchor [0.5, 0.75], its posts, 8 px down, with anchor [0.5, 0.5]; each box where the file draws it', async () => {
    const world = must(w, 'a hub with the import kind\'s tilemap tool');
    const iso = must(fragmentSets(world, await importDone(world, 'tall-iso.tmx')), 'tall-iso.tmx\'s sets').sets;
    drawnWhereTheFileDrawsIt(must(setNamed(iso, TALL_ISO.set), 'the walls set'), TALL_ISO);
    const square = must(fragmentSets(world, await importDone(world, 'tall-square.tmx')), 'tall-square.tmx\'s sets').sets;
    drawnWhereTheFileDrawsIt(must(setNamed(square, TALL_SQUARE.set), 'the trees set'), TALL_SQUARE);
    drawnWhereTheFileDrawsIt(must(setNamed(square, TALL_OFFSET.set), 'the posts set'), TALL_OFFSET);
  }, TIMEOUT);

  it('mixed.tmx fails the job naming the layer mixed and both sizes, 16 × 32 and 32 × 32, with nothing written', async () => {
    const world = must(w, 'a hub with the import kind\'s tilemap tool');
    const reason = await importRefused(world, 'mixed.tmx');
    console.log(`${AC[6]} mixed.tmx: ${reason}`);
    expect(word(reason, MIXED.layer), `the reason names the layer ${MIXED.layer}: ${show(reason, 600)}`).toBe(true);
    for (const [a, b] of MIXED.sizes) expect(new RegExp(`${a}\\s*[×x,]\\s*${b}`).test(reason), `the reason names the size ${a} × ${b}: ${show(reason, 600)}`).toBe(true);
  }, TIMEOUT);

  it('planted leaves_draw_out: runs-as-is qualifies and is listed; the importer leaving draw out fails the kind\'s qualification naming the set, and isn\'t listed', async () => {
    const world = must(w, 'a hub with the import kind\'s tilemap tool');
    const text = await plantRefusal(world, 'leaves_draw_out');
    expect([TALL_ISO.set, TALL_SQUARE.set, TALL_OFFSET.set].some((s) => word(text, s)), `the refusal names a set that carries draw, walls, trees or posts: ${text.slice(-1200)}`).toBe(true);
  }, TIMEOUT);
});
