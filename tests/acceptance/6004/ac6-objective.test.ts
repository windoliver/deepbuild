import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild } from '../190/helpers.ts';
import { judgeRule } from '../1805/helpers.ts';
import { AC } from './helpers.ts';
import { RULE, STEPS, VILLAGE_ITEM, explorerRuns, villagePiece, type VillageRun } from './playtest.ts';
import { HANDED_OVER, LETTER_OBJECTIVE, villageGraph } from './village.ts';

prebuild(() => { logicBin(); });

const OPEN = 1;
const handedOver = (runs: VillageRun[]): { graph: number; run: number; step: number; objective: number }[] => runs.flatMap((r, run) => {
  const step = r.entered.findIndex((nodes) => nodes.includes(HANDED_OVER));
  return step < 0 ? [] : [{ graph: 0, run, step, objective: LETTER_OBJECTIVE }];
});
const noneOpen = (runs: VillageRun[]): number[] => runs.flatMap((r, run) => (r.objectives.some((o, k) => !o.includes(OPEN) && r.ended[k]! < 0) ? [run] : []));

describe(`${AC[6]} an objective is open at every step until the story ends`, () => {
  it(`${AC[6]} the village where handing over the letter opens the next objective passes story.on`, () => {
    const on = judgeRule(villagePiece(villageGraph()), STEPS, 'story.on', RULE, VILLAGE_ITEM);
    expect([on.verdict, on.fails], `story.on on the village: ${JSON.stringify(on.raw).slice(0, 1500)}`).toEqual(['PASS', []]);
  }, TIMEOUT);

  it(`${AC[6]} a planted village where it opens none fails story.on in each run that takes that choice, naming the run, the step and the objective closed`, async () => {
    const piece = villagePiece(villageGraph({ letterOpensNothing: true }));
    const runs = await explorerRuns(piece);
    const taken = handedOver(runs);
    expect(taken.length, 'some run hands the letter over').toBeGreaterThan(0);
    expect(noneOpen(runs), 'those runs, and no other, reach a step with no objective open').toEqual(taken.map((t) => t.run));
    const on = judgeRule(piece, STEPS, 'story.on', RULE, VILLAGE_ITEM);
    expect([on.verdict, on.fails], `story.on on the planted village: ${JSON.stringify(on.raw).slice(0, 1500)}`).toEqual(['FAIL', taken]);
  }, TIMEOUT);
});
