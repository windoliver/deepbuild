import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild } from '../190/helpers.ts';
import { useRender } from '../536/helpers.ts';
import {
  AC, C2_CELL, agreeOf, arraysAt, bakeCall, bakedOf, editValue, expand, judgeCall, piece, plantOf, run, terrainAfter, tilesPack, useStore,
  type Grid, type Link, type Steps,
} from '../934/helpers.ts';
import { retiledCells, squareGrid } from './helpers.ts';

prebuild(() => { logicBin(); });
const bin = useRender();
const stores = useStore();

const BLOCK = [[1225, 1227], [1289, 1291], [1353, 1355]].flatMap(([a, b]) => Array.from({ length: b! - a! + 1 }, (_, i) => a! + i));
const square = squareGrid('corners_and_sides');
const EDITED = C2_CELL[1] * square.cols + C2_CELL[0];
const SQUARE_STEPS: Steps = [[], [editValue(EDITED, 0)]];

const recipeBeforeAndAfterTheEdit = () => expand(bin(), stores(square), square, [square.initial, terrainAfter(square, SQUARE_STEPS, 1)]);

function changedBy(g: Grid, steps: Steps, link: Link) {
  const [reply] = run([bakeCall(piece({ g: { g, steps, link, every: 1 } }), 2)]);
  const b = bakedOf(reply!, 'g', g.name);
  const [before, after] = [arraysAt(b, 0, g.name), arraysAt(b, 1, g.name)];
  return { b, cells: retiledCells({ tile: before['tile']!, flip: before['flip']! }, { tile: after['tile']!, flip: after['flip']! }) };
}

describe(`${AC[2]} a one-cell edit of the square grid rewrites only its 3 × 3 block`, () => {
  it(`${AC[2]} a one-cell edit at (10, 20) of the 64-wide square grid with precedence [water, sand, grass] changes tile or flip only in rows 1,225–1,227, 1,289–1,291 and 1,353–1,355, and the bake's changed row ranges for tile at that step lie within the same rows`, () => {
    expect([EDITED, square.initial[EDITED]], '(10, 20) is row 1,290, grass before the edit to water').toEqual([1290, 2]);
    const [before, after] = recipeBeforeAndAfterTheEdit();
    expect(retiledCells(before!, after!), 'the recipe retiles every cell of the 3 × 3 block and no other').toEqual(BLOCK);
    const { b, cells } = changedBy(square, SQUARE_STEPS, tilesPack().ref);
    expect(cells, 'the edited cell itself is retiled').toContain(EDITED);
    expect(cells.filter((i) => !BLOCK.includes(i)), 'no cell outside the 3 × 3 block changes').toEqual([]);
    const ranges = b.ranges.filter((r) => r['step'] === 1 && r['array'] === 'tile');
    expect(ranges.length, 'the bake hands over changed row ranges for tile at step 1').toBeGreaterThan(0);
    for (const r of ranges) {
      const [start, end] = [r['start'] as number, r['end'] as number];
      expect((r['values'] as unknown[]).length, `range [${start}, ${end}) carries one value a row`).toBe(end - start);
      const outside = Array.from({ length: end - start }, (_, i) => start + i).filter((i) => !BLOCK.includes(i));
      expect(outside, `the range [${start}, ${end}) lies within the block's rows`).toEqual([]);
    }
  }, TIMEOUT);

  it(`${AC[2]} a planted library that retiles only the edited cell leaves a neighbour stale and fails tiles.agree, naming the first such neighbour and the step`, () => {
    const [before, after] = recipeBeforeAndAfterTheEdit();
    const stale = BLOCK.filter((i) => i !== EDITED && before!.tile[i] !== after!.tile[i]);
    expect(stale.length, 'the recipe retiles all 8 neighbours of (10, 20)').toBe(8);
    const first = stale[0]!;
    const { link, pack } = plantOf('edited_cell_only');
    const steps = 2;
    const [twin, reference] = run([
      judgeCall(piece({ g: { g: square, steps: SQUARE_STEPS, link, every: 1 } }, [pack]), steps),
      judgeCall(piece({ g: { g: square, steps: SQUARE_STEPS, link: tilesPack().ref, every: 1 } }), steps),
    ]);
    expect(agreeOf(reference!, 'g', 'the reference library').verdict, 'the reference library agrees on the same edit').toBe('PASS');
    const agree = agreeOf(twin!, 'g', 'tiles_edited_cell_only@1');
    expect(agree.verdict, 'tiles.agree fails the planted library').toBe('FAIL');
    const f = agree.fails[0]!;
    expect({ checkpoint: f.checkpoint, step: f.step, cell: f.cell, library: f.library.tile, recipe: f.recipe.tile }, 'the failure names the first stale neighbour, the step and both tiles').toEqual({
      checkpoint: 2, step: 1, cell: [first % square.cols, Math.floor(first / square.cols)], library: before!.tile[first], recipe: after!.tile[first],
    });
  }, TIMEOUT);
});
