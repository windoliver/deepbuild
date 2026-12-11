// AC6 #195.97e2af32: tiles.transitions with edges_6 for water and grass writes the terrain and six edge labels of each
// of its 64 tiles, and the 6 by 6 pointy odd hex fixture's terrain recipe, given only those tiles, finds a tile for
// every cell; each declared label equals the class whose base tile fills that edge's midpoint, by the job's own
// fixture, and a planted job that numbers edges clockwise fails that fixture, naming the tile and the edge.
// README: The surface under test; Readings (the fixture's sand read as grass, precedence grass before water).
import { describe, expect, it } from 'vitest';
import { FLOOR, cellsOf, check, describeErrors, putAssets, terrainDoc, tilesOf, useDir, wanted, type JsonObject, type JsonValue, type Terrain } from '../../536/helpers.ts';
import { decodePng } from '../../467/helpers.ts';
import { atlasJob, basePng, transitionsJob } from './fixtures.ts';
import {
  AC, TIMEOUT, built, checkFailures, expectedNames, namesEdge, namesWord, pixelAt, rowProblems, rowsOf, run, same, show, tileImages,
} from './helpers.ts';

const KIND = 'tiles.transitions';
const W = 32;
const H = 28;
const BASES = { water: basePng('water', 1961, W, H), grass: basePng('grass', 1962, W, H) };
const JOB = transitionsJob(BASES, [['water', 'grass']], 'edges_6', 195);
const MIDPOINTS: [number, number][] = [[W, H / 2], [(3 * W) / 4, H / 8], [W / 4, H / 8], [0, H / 2], [W / 4, (7 * H) / 8], [(3 * W) / 4, (7 * H) / 8]];
const probe = (i: number): [number, number] => {
  const [mx, my] = MIDPOINTS[i]!;
  return [Math.floor(mx + (W / 2 - mx) / 8), Math.floor(my + (H / 2 - my) / 8)];
};
const CELLS: [number, number, Terrain][] = FLOOR.map(([cx, cy, t]) => [cx, cy, t === 'sand' ? 'grass' : t]);
const dir = useDir();

describe(`${AC[6]} edges_6 labels and the hex recipe`, () => {
  it(`${AC[6]} edges_6 for water and grass writes the terrain and six counterclockwise edge labels of each of its 64 tiles, each label the class whose base fills that edge's midpoint, and the job's own fixture passes`, async () => {
    const ran = await run(KIND, JOB);
    const rows = rowsOf(ran, 'the water and grass run');
    expect(rows.map((r) => r.name), '64 tiles in mask order').toEqual(expectedNames([['water', 'grass']], 'edges_6'));
    expect(rowProblems(rows, 'edges_6').slice(0, 10), 'each row declares terrain water (grass for mask 63) and edge i grass where bit i is set').toEqual([]);
    const tiles = tileImages(ran, rows, 'the water and grass run');
    const bases = { water: decodePng(BASES.water), grass: decodePng(BASES.grass) };
    const off: string[] = [];
    for (const r of rows) for (let i = 0; i < 6; i++) {
      const [x, y] = probe(i);
      const label = r.edges?.[i] as 'water' | 'grass' | undefined;
      const p = pixelAt(tiles[r.name]!, x, y);
      if (!label || !bases[label] || !same(p, pixelAt(bases[label], x, y))) off.push(`${r.name} edge ${i} declares ${String(label)}; (${x}, ${y}) is [${p.join(', ')}]`);
    }
    expect(off.slice(0, 10), "each edge's midpoint, moved an eighth toward the centre, shows the declared class's base").toEqual([]);
    expect(await checkFailures(KIND, JOB, ran), "the job's own fixture, tiles.transitions.edges, and its other output checks pass").toEqual({});
  }, TIMEOUT);

  it(`${AC[6]} the 6 by 6 pointy odd hex fixture's terrain recipe, given only the 64 water and grass tiles packed by atlas.pack, finds a tile for every cell with the labels it wants`, async () => {
    const ran = await run(KIND, JOB);
    const rows = rowsOf(ran, 'the water and grass run');
    const packed = await run('atlas.pack', atlasJob(rows.map((r) => r.name), rows.map((r) => ran.outputs[`tile.${r.name}`]!), [W, H], 512));
    const index = JSON.parse(packed.outputs['index']!.toString('utf8')) as Record<string, number>;
    const store = dir();
    const [asset] = putAssets(store, [packed.outputs['atlas']!]);
    const tiles = rows.map((r) => ({ tile: index[r.name]!, terrain: r.terrain, edges: r.edges ?? [] }));
    const d = terrainDoc('hex-water-grass', asset!, {
      atlas: { asset: asset!, cell: [W, H], margin: [1, 1], separation: [2, 2], padding: 1 },
      tiles: tiles as unknown as JsonValue, cells: CELLS as unknown as JsonValue, precedence: ['grass', 'water'],
    } as JsonObject);
    const { answer, errors } = check(await built('deep-canvas-render'), d, { store });
    expect(errors, `the recipe finds a tile for every cell: ${describeErrors(errors)}`).toEqual([]);
    const got = tilesOf(answer);
    const map = cellsOf(CELLS);
    const problems = CELLS.flatMap(([cx, cy, own]) => {
      const t = tiles.find((x) => x.tile === got.get(`${cx},${cy}`));
      const want = wanted(map, cx, cy);
      if (!t) return [`(${cx}, ${cy}): tile ${String(got.get(`${cx},${cy}`))} isn't one of the 64`];
      return t.terrain === own && show(t.edges) === show(want) ? [] : [`(${cx}, ${cy}) ${own} wants ${show(want)}; tile ${t.tile} is ${t.terrain} ${show(t.edges)}`];
    });
    expect(problems, 'every cell takes one of the 64 tiles with its own terrain and the six labels it wants').toEqual([]);
  }, TIMEOUT);

  it(`${AC[6]} planted edges_clockwise fails the job's own fixture, tiles.transitions.edges, naming a mislabelled tile and its edge`, async () => {
    const ran = await run(KIND, JOB, 'edges_clockwise');
    const rows = rowsOf(ran, 'the planted run');
    const wrong = rows.flatMap((r) => [0, 1, 2, 3, 4, 5].filter((i) => r.edges?.[i] !== ((r.mask >> i) & 1 ? 'grass' : 'water')).map((i): [string, number] => [r.name, i]));
    expect(wrong.length, 'the planted job declares some edge labels its tiles do not show').toBeGreaterThan(0);
    const found = await checkFailures(KIND, JOB, ran);
    expect(Object.keys(found), `the planted run fails tiles.transitions.edges: ${show(found)}`).toContain('tiles.transitions.edges');
    const failures = found['tiles.transitions.edges']!;
    expect(failures.some((f) => wrong.some(([n, i]) => namesWord(f, n) && namesEdge(f, i))), `a failure names a mislabelled tile and its edge (${show(wrong.slice(0, 6))}): ${show(failures)}`).toBe(true);
  }, TIMEOUT);
});
