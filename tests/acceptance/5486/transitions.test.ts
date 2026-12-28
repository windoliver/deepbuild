import { beforeAll, expect, it } from 'vitest';
import { atlasJob, basePng, sha256, transitionsJob, type Ran } from '../195/jobs/fixtures.ts';
import { checkFailures, jobTool, rowsOf, run, tileImages, type Row } from '../195/jobs/helpers.ts';
import { decodePng, px } from '../467/helpers.ts';
import { keyOf, passing, putAssets, squareDoc, useDir, type Cell } from '../2385/helpers.ts';
import { useBinary } from '../3467/helpers.ts';

const render = useBinary('deep-canvas-render');
const dir = useDir();
const kind = 'tiles.transitions';
const rules = 'corners_and_sides';
const bases = { grass: basePng('grass', 54861, 16, 16), water: basePng('water', 54862, 16, 16) };
const job = transitionsJob(bases, [['grass', 'water']], rules, 5486);
let result: Ran;
let rows: (Row & { labels: string[] })[];

beforeAll(async () => {
  result = await run(kind, job);
  rows = rowsOf(result, kind) as typeof rows;
});

it('AC1 #5486.9436ebe1 writes 47 distinct grass tiles with water around the grass centre of mask 255', () => {
  const tiles = tileImages(result, rows, kind);
  expect(rows).toHaveLength(47);
  expect(new Set(rows.map(r => r.labels.join())).size).toBe(47);
  expect(new Set(Object.values(tiles).map(t => sha256(t.rgba))).size).toBe(47);
  const island = rows.find(r => r.mask === 255)!;
  expect(island).toMatchObject({ terrain: 'grass', labels: ['water', 'grass', 'water', 'grass', 'water', 'grass', 'water', 'grass'] });
  expect(rows.every(r => r.terrain === 'grass')).toBe(true);
  expect(px(tiles[island.name]!, 8, 8)).toEqual(px(decodePng(bases.grass), 8, 8));
});

it('AC1 #5486.9436ebe1 picks mask 255 at (2, 2) and the water base for all 24 other cells', async () => {
  const packed = await run('atlas.pack', atlasJob(
    [...rows.map(r => r.name), 'water'], [...rows.map(r => result.outputs[`tile.${r.name}`]!), bases.water], [16, 16], 128,
  ));
  const index = JSON.parse(packed.outputs['index']!.toString()) as Record<string, number>;
  const [asset] = putAssets(dir(), [packed.outputs['atlas']!]);
  const cells = Array.from({ length: 25 }, (_, i): Cell => [i % 5, Math.floor(i / 5), i === 12 ? 'grass' : 'water']);
  const tiles = rows.map(r => ({ tile: index[r.name]!, terrain: r.terrain, labels: r.labels }));
  tiles.push({ tile: index.water!, terrain: 'water', labels: Array(8).fill('water') });
  const doc = squareDoc('island', asset!, { cells, tiles, rules, precedence: ['water', 'grass'] }, { margin: [1, 1], separation: [2, 2] });
  const chosen = passing(render(), doc, dir(), 'grass at (2, 2) surrounded by water');
  const island = index[rows.find(r => r.mask === 255)!.name];
  for (const [x, y, terrain] of cells) expect(chosen.get(keyOf(x, y)), keyOf(x, y)).toBe(terrain === 'grass' ? island : index.water);
});

it('AC2 #5486.9ba4b08b passes the job’s registered coverage and edge checks on the same output', async () => {
  expect((await jobTool(kind)).checks).toEqual(expect.arrayContaining(['tiles.coverage', 'tiles.transitions.edges']));
  expect(await checkFailures(kind, job, result)).toEqual({});
});
