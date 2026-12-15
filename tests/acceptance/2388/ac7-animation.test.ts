import { beforeAll, describe, expect, it } from 'vitest';
import { FLAME, TOO_MANY } from './fixtures.ts';
import { AC, TIMEOUT, atlasOf, cellDiffersFromTile, fragmentSets, importDone, importRefused, must, openWorld, plantRefusal, setNamed, show, word, type World } from './helpers.ts';

let w: World | string;
beforeAll(async () => { w = await openWorld(); }, TIMEOUT);

const rational = (text: string): [number, number] | null => { const m = /^\s*(\d+)\s*(?:\/\s*(\d+)\s*)?$/.exec(text); return m ? [Number(m[1]), Number(m[2] ?? 1)] : null; };
const namesTheTile = (text: string): boolean => (word(text, FLAME.set) && word(text, FLAME.tile)) || word(text, FLAME.gid);

describe(`${AC[7]} A tile animated by four frames of 200, 100, 100 and 400 ms comes in as 8 consecutive cells at 10 a second, and its row shows the first, second, third and fourth frame at 0, 0.25, 0.35 and 0.75 s. A planted importer that gives each frame the mean time shows the second frame at 0.35 s and fails, naming the tile. Frames of 1 and 999 ms need 1,000 cells and fail the job, naming the tile and 1,000`, () => {
  it('flame.tmx\'s animated tile comes in as 8 consecutive cells at 10 a second, its row showing frames one to four at 0, 0.25, 0.35 and 0.75 s', async () => {
    const world = must(w, 'a hub with the import kind\'s tilemap tool');
    const { fragment, sets } = must(fragmentSets(world, await importDone(world, 'flame.tmx')), 'the fragment\'s sets');
    const set = must(setNamed(sets, FLAME.layer), 'the hearth set');
    const row = set.rows.find((r) => r.cx === FLAME.cell[0] && r.cy === FLAME.cell[1]);
    expect(row, `a row at (${FLAME.cell.join(', ')})`).toBeDefined();
    const rate = rational(row!.rate);
    console.log(`${AC[7]} flame.tmx (${FLAME.cell.join(', ')}): tile ${row!.tile}, frames ${row!.frames}, frame_rate ${show(row!.rate)}`);
    expect(row!.frames, 'its row plays 8 cells').toBe(FLAME.cells.length);
    expect(rate && rate[0] / rate[1], `at ${FLAME.rate} a second`).toBe(FLAME.rate);
    const atlas = must(atlasOf(world, fragment, set), 'the hearth set\'s atlas');
    FLAME.cells.forEach((t, k) => expect(cellDiffersFromTile(atlas, set, row!.tile + k, 'tiles', t), `atlas cell ${row!.tile + k}, the row's cell ${k} in play order, is tile ${t}`).toBe(''));
    for (const [ms, t] of FLAME.times) {
      const shown = Math.floor((ms * rate![0]) / (rate![1] * 1000)) % row!.frames;
      console.log(`${AC[7]} at ${ms / 1000} s the row shows its cell ${shown}, want tile ${t}`);
      expect(cellDiffersFromTile(atlas, set, row!.tile + shown, 'tiles', t), `at ${ms / 1000} s the row shows tile ${t}`).toBe('');
    }
  }, TIMEOUT);

  it('flame-1000.tmx, frames of 1 and 999 ms, fails the job naming the tile and 1,000, with nothing written', async () => {
    const world = must(w, 'a hub with the import kind\'s tilemap tool');
    const reason = await importRefused(world, 'flame-1000.tmx');
    console.log(`${AC[7]} flame-1000.tmx: ${reason}`);
    expect(namesTheTile(reason), `the reason names the tile, ${FLAME.set} ${FLAME.tile} or gid ${FLAME.gid}: ${show(reason, 600)}`).toBe(true);
    expect(/(^|[^0-9])1[,\s]?000([^0-9]|$)/.test(reason), `the reason names ${TOO_MANY.count}: ${show(reason, 600)}`).toBe(true);
  }, TIMEOUT);

  it('planted mean_frame_time: runs-as-is qualifies and is listed; the importer giving each frame the mean time fails the kind\'s qualification naming the tile, and isn\'t listed', async () => {
    const world = must(w, 'a hub with the import kind\'s tilemap tool');
    const text = await plantRefusal(world, 'mean_frame_time');
    expect(namesTheTile(text), `the refusal names the tile, ${FLAME.set} ${FLAME.tile} or gid ${FLAME.gid}: ${text.slice(-1200)}`).toBe(true);
  }, TIMEOUT);
});
