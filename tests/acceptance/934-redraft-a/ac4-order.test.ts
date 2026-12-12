import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild } from '../190/helpers.ts';
import { useRender } from '../536/helpers.ts';
import {
  AC, AFTER_EDITS, EVERY, SEED, STEPS, agreeOf, arraysAt, bakeCall, bakedOf, expand, firstDifference, judgeCall, piece, plainTile, plantOf, reversed, run,
  seededEdits, terrainAfter, tilesPack, useStore,
} from '../934/helpers.ts';
import { squareGrid } from './helpers.ts';

prebuild(() => { logicBin(); });
const bin = useRender();
const stores = useStore();

const g = squareGrid('corners_and_sides');
const forward = seededEdits(g, SEED + 7);
const back = reversed(forward);
const SEEKS = AFTER_EDITS.map((c) => c - EVERY);

describe(`${AC[4]} a cell's tile depends only on the terrain and the seed, never on the order of edits, and seeking equals playing`, () => {
  it(`${AC[4]} with 4 variants of the plain grass tile, the 1,000 edits applied in reverse order end in equal tile arrays, and a seek from each checkpoint gives the arrays a straight run gives`, () => {
    const grass = plainTile(g.tiles, 'grass');
    expect(grass.length, 'the plain grass tile has 4 variants').toBe(4);
    expect(terrainAfter(g, back, STEPS - 1), 'the reversed edits end in the same terrain').toEqual(terrainAfter(g, forward, STEPS - 1));
    const [end] = expand(bin(), stores(g), g, [terrainAfter(g, forward, STEPS - 1)]);
    expect(grass.filter((v) => end!.tile.includes(v)), 'the recipe draws every one of the 4 grass variants over the edited grid').toEqual(grass);
    const link = tilesPack().ref;
    const [one, two] = run([
      bakeCall(piece({ g: { g, steps: forward, link, every: EVERY } }), STEPS, SEEKS),
      bakeCall(piece({ g: { g, steps: back, link, every: EVERY } }), STEPS),
    ]);
    const [a, b] = [bakedOf(one!, 'g', 'in order'), bakedOf(two!, 'g', 'reversed')];
    const [endA, endB] = [arraysAt(a, STEPS - 1, 'in order'), arraysAt(b, STEPS - 1, 'reversed')];
    expect(endB['tile'], 'the reversed edits end in the tile array the edits in order give').toEqual(endA['tile']);
    expect(endB['flip'], 'and the same flip array').toEqual(endA['flip']);
    expect(a.seeks.length, 'one seek from each checkpoint before the last').toBe(SEEKS.length);
    a.seeks.forEach((s, n) => {
      const c = SEEKS[n]!;
      expect(s['from'], `the seek to ${c} restores checkpoint ${c}`).toBe(c);
      const hashes = (s['hashes'] as Record<string, string[]>)['g'];
      expect(hashes, `the seek from checkpoint ${c} gives steps ${c} to ${c + EVERY - 1} the straight run's step hashes, which cover the arrays`).toEqual(Array.from({ length: EVERY }, (_, i) => a.hashes.get(c + i)));
      const next = s['checkpoint'] as { step: number; deep_hash: Record<string, string> };
      expect([next.step, next.deep_hash['g']], `and reaches checkpoint ${c + EVERY} in the straight run's state`).toEqual([c + EVERY, a.checkpoints.get(c + EVERY)]);
    });
  }, TIMEOUT);

  it(`${AC[4]} a planted library that draws variants from a counter in its memory ends in different tiles for the reversed order and fails tiles.agree, naming the first cell`, () => {
    const recipe = expand(bin(), stores(g), g, AFTER_EDITS.map((c) => terrainAfter(g, forward, c - 1)));
    const { link, pack } = plantOf('counter_variants');
    const [one, two, judged] = run([
      bakeCall(piece({ g: { g, steps: forward, link, every: EVERY } }, [pack]), STEPS),
      bakeCall(piece({ g: { g, steps: back, link, every: EVERY } }, [pack]), STEPS),
      judgeCall(piece({ g: { g, steps: forward, link, every: EVERY } }, [pack]), STEPS),
    ]);
    const [a, b] = [bakedOf(one!, 'g', 'in order'), bakedOf(two!, 'g', 'reversed')];
    expect(arraysAt(b, STEPS - 1, 'reversed')['tile'], 'tiles_counter_variants@1 ends in other tiles for the reversed order').not.toEqual(arraysAt(a, STEPS - 1, 'in order')['tile']);
    const firsts = AFTER_EDITS.map((c, n) => {
      const x = arraysAt(a, c - 1, 'in order');
      return { c, n, i: firstDifference({ tile: x['tile']!, flip: x['flip']! }, recipe[n]!), tile: x['tile']! };
    }).filter((f) => f.i >= 0);
    expect(firsts.length, 'its tiles differ from the recipe\'s at some checkpoint').toBeGreaterThan(0);
    const { c, n, i, tile } = firsts[0]!;
    const agree = agreeOf(judged!, 'g', 'tiles_counter_variants@1');
    expect(agree.verdict, 'tiles.agree fails it').toBe('FAIL');
    const f = agree.fails[0]!;
    expect({ checkpoint: f.checkpoint, step: f.step, cell: f.cell, library: f.library.tile, recipe: f.recipe.tile }, 'naming the first cell that differs, the step and both tiles').toEqual({
      checkpoint: c, step: c - 1, cell: [i % g.cols, Math.floor(i / g.cols)], library: tile[i], recipe: recipe[n]!.tile[i],
    });
  }, TIMEOUT);
});
