import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild } from '../190/helpers.ts';
import { interfaceRuns } from '../416/interfaces/helpers.ts';
import { useRender } from '../536/helpers.ts';
import {
  AC, AFTER_EDITS, EVERY, IFACE, SEED, STEPS, agreeOf, arraysAt, bakeCall, bakedOf, checkCall, expand, firstDifference, hexGrid, judgeCall, piece, run,
  seededEdits, squareGrid, terrainAfter, tilesPack, useStore, type Grid,
} from './helpers.ts';

prebuild(() => { logicBin(); });
const bin = useRender();
const stores = useStore();

function agreesAtEveryCheckpoint(g: Grid): void {
  const steps = seededEdits(g, SEED + 7);
  expect([steps.length, steps.flat().length], `${g.name}: a 600-step track of 1,000 one-cell edits`).toEqual([STEPS, 1000]);
  const terrains = AFTER_EDITS.map((c) => terrainAfter(g, steps, c - 1));
  const recipe = expand(bin(), stores(g), g, terrains);
  const t = tilesPack();
  const p = piece({ g: { g, steps, link: t.ref, every: EVERY } });
  const [baked, judged] = run([bakeCall(p, STEPS), judgeCall(p, STEPS)]);
  const b = bakedOf(baked!, 'g', g.name);
  for (const c of AFTER_EDITS) expect(b.checkpoints.has(c), `${g.name}: the bake takes checkpoint ${c}`).toBe(true);
  AFTER_EDITS.forEach((c, n) => {
    const a = arraysAt(b, c - 1, g.name);
    expect(a['terrain'], `${g.name}: the terrain array at checkpoint ${c} is the track's`).toEqual(terrains[n]);
    const i = firstDifference({ tile: a['tile']!, flip: a['flip']! }, recipe[n]!);
    expect(i, i < 0 ? '' : `${g.name}, checkpoint ${c}: cell (${i % g.cols}, ${Math.floor(i / g.cols)}) has tile ${String(a['tile']![i])} flip ${String(a['flip']![i])}, the recipe's expansion tile ${recipe[n]!.tile[i]} flip ${recipe[n]!.flip[i]}`).toBe(-1);
  });
  const agree = agreeOf(judged!, 'g', g.name);
  expect(agree, `${g.name}: tiles.agree passes at every checkpoint`).toEqual({ verdict: 'PASS', fails: [], checkpoints: AFTER_EDITS });
}

describe(`${AC[1]} the reference library's tile and flip equal the recipe's expansion at all 10 checkpoints`, () => {
  it(`${AC[1]} on a 64 × 64 square grid of three terrains under sides and under corners_and_sides, edited by 600 steps of 1,000 seeded one-cell edits, tile and flip equal the recipe's expansion cell for cell at all 10 checkpoints and tiles.agree passes`, () => {
    const g = squareGrid('corners_and_sides');
    agreesAtEveryCheckpoint(squareGrid('sides'));
    agreesAtEveryCheckpoint(g);
    const t = tilesPack();
    const [checked] = run([checkCall(piece({ g: { g, steps: [], link: t.ref, every: EVERY } }))]);
    const runs = interfaceRuns(checked!, 'g', t.ref.name)[IFACE];
    expect(runs?.map((r) => [r.fixture, r.verdict]).sort(), `${t.ref.name} links through ${IFACE}, every fixture of it run and passed`).toEqual(t.iface.fixtures.map((f) => [f, 'PASS']).sort());
  }, TIMEOUT);

  it(`${AC[1]} on a 32 × 32 hex grid under edges_6 with precedence [water, sand, grass], edited by 600 steps of 1,000 seeded one-cell edits, tile and flip equal the recipe's expansion cell for cell at all 10 checkpoints and tiles.agree passes`, () => {
    agreesAtEveryCheckpoint(hexGrid());
  }, TIMEOUT);
});
