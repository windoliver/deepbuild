import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, obj, prebuild, refusedOf, type JsonObject } from '../190/helpers.ts';
import { refusalWhere } from '../416/interfaces/helpers.ts';
import { useRender } from '../536/helpers.ts';
import {
  AC, IFACE, agreeOf, arraysAt, bakeCall, bakedOf, bytesOf, checkCall, claiming, editValue, expand, judgeCall, packJson, piece, plainTile, plantOf,
  run, terrainAfter, tileWith, tilesPack, useStore, type Assets, type Steps,
} from '../934/helpers.ts';
import { fiveGrid } from './helpers.ts';

prebuild(() => { logicBin(); });
const bin = useRender();
const stores = useStore();

const g = fiveGrid();
const STEPS: Steps = [[editValue(12, 1)]];
const cornerToward = (labels: string[], corner: number): string[] => labels.map((l, i) => (i === corner ? 'water' : l));
const GRASS = Array(8).fill('grass') as string[];
const DIAGONALS: { cell: [number, number]; corner: number }[] = [
  { cell: [1, 1], corner: 3 }, { cell: [3, 1], corner: 5 }, { cell: [1, 3], corner: 1 }, { cell: [3, 3], corner: 7 },
];
const index = ([x, y]: [number, number]): number => y * g.cols + x;

describe(`${AC[3]} on a 5 × 5 grass grid with water at (2, 2) and precedence [water, grass], each diagonal cell takes the tile whose corner toward the water is water`, () => {
  it(`${AC[3]} under corners_and_sides the library gives each of the 4 diagonal cells the tile whose corner toward (2, 2) is water, as the recipe does, and tiles.agree passes`, () => {
    expect([g.terrains, g.precedence], 'terrain 0 is grass, 1 is water, and water comes first').toEqual([['grass', 'water'], ['water', 'grass']]);
    const [recipe] = expand(bin(), stores(g), g, [terrainAfter(g, STEPS, 0)]);
    const want = DIAGONALS.map((d) => tileWith(g.tiles, 'grass', cornerToward(GRASS, d.corner)));
    expect(DIAGONALS.map((d) => recipe!.tile[index(d.cell)]), 'the recipe gives each diagonal cell its corner tile').toEqual(want);
    const p = piece({ g: { g, steps: STEPS, link: tilesPack().ref, every: 1 } });
    const [baked, judged] = run([bakeCall(p, 1), judgeCall(p, 1)]);
    const tile = arraysAt(bakedOf(baked!, 'g', g.name), 0, g.name)['tile']!;
    expect(DIAGONALS.map((d) => tile[index(d.cell)]), 'the library gives (1, 1), (3, 1), (1, 3) and (3, 3) the tiles whose SE, SW, NE and NW corners are water').toEqual(want);
    expect(agreeOf(judged!, 'g', 'the reference library'), 'tiles.agree passes').toEqual({ verdict: 'PASS', fails: [], checkpoints: [1] });
  }, TIMEOUT);

  it(`${AC[3]} the planted library that ignores diagonals gives (1, 1) the full grass tile and fails the interface's fixture and tiles.agree, naming (1, 1)`, () => {
    const [recipe] = expand(bin(), stores(g), g, [terrainAfter(g, STEPS, 0)]);
    const full = plainTile(g.tiles, 'grass');
    expect(full.length, 'one full grass tile').toBe(1);
    expect(recipe!.tile[index([1, 1])], 'the recipe gives (1, 1) the tile whose SE corner is water, not the full grass tile').toBe(tileWith(g.tiles, 'grass', cornerToward(GRASS, 3)));
    const { link, pack } = plantOf('ignores_diagonals');
    const p = piece({ g: { g, steps: STEPS, link, every: 1 } }, [pack]);
    const [baked, judged] = run([bakeCall(p, 1), judgeCall(p, 1)]);
    expect(arraysAt(bakedOf(baked!, 'g', g.name), 0, g.name)['tile']![index([1, 1])], 'tiles_ignores_diagonals@1 gives (1, 1) the full grass tile').toBe(full[0]);
    const agree = agreeOf(judged!, 'g', 'tiles_ignores_diagonals@1');
    expect(agree.verdict, 'tiles.agree fails it').toBe('FAIL');
    const f = agree.fails[0]!;
    expect({ checkpoint: f.checkpoint, step: f.step, cell: f.cell, library: f.library.tile, recipe: f.recipe.tile }, 'naming (1, 1), the step and both tiles').toEqual({
      checkpoint: 1, step: 0, cell: [1, 1], library: full[0], recipe: recipe!.tile[index([1, 1])],
    });

    const t = tilesPack();
    const fixture = obj(JSON.parse(bytesOf(t.assets, t.iface.fixtures[0]!).toString('utf8')) as JsonObject, 'tiles.lib@1\'s first fixture');
    const params = obj(obj(fixture['item'], 'its item')['params'], 'its params');
    const decl = obj(params['tiles'], 'its item\'s tiles');
    expect([obj(decl['grid'], 'grid')['size'], decl['rules']], 'tiles.lib@1\'s first fixture is the 5 × 5 grid under corners_and_sides').toEqual([[5, 5], 'corners_and_sides']);
    const theirs = (decl['tiles'] as JsonObject[]).map((x) => ({ tile: x['tile'] as number, terrain: x['terrain'] as string, labels: x['labels'] as string[] }));
    const assets: Assets = { ...t.assets };
    const claims = packJson(claiming('ignores_diagonals'), assets);
    const [reply] = run([checkCall({ seed: 0, packs: [claims], items: { fixture: { kind: 'logic@1', params: { ...params, links: [{ name: 'planted_tiles@1', asset: link.asset }] } } }, assets })]);
    const r = refusedOf(reply!, 'tiles_ignores_diagonals carried as planted_tiles@1 claiming tiles.lib@1');
    expect(r.code, 'it is refused at link').toBe('link_refused');
    const named = refusalWhere(r.refusals, (x) => x['interface'] === IFACE && x['fixture'] === t.iface.fixtures[0], 'a refusal names tiles.lib@1 and its 5 × 5 fixture');
    expect([named['array'], named['index'], named['actual'], named['expected']], 'naming tile at (1, 1), the full grass tile against the one whose SE corner is water').toEqual([
      'tile', 6, tileWith(theirs, 'grass', GRASS), tileWith(theirs, 'grass', cornerToward(GRASS, 3)),
    ]);
  }, TIMEOUT);
});
