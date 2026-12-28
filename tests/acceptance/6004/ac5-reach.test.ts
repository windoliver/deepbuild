import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild } from '../190/helpers.ts';
import { judgeRule } from '../1805/helpers.ts';
import { AC } from './helpers.ts';
import { RULE, RUNS, STEPS, VILLAGE_ITEM, explorerRuns, villagePiece } from './playtest.ts';
import { BELL_ENDING, BELL_NODE, VILLAGE, villageGraph } from './village.ts';

prebuild(() => { logicBin(); });

const count = (n: number): number[] => Array.from({ length: n }, (_, i) => i);
const union = (lists: number[][]): number[] => [...new Set(lists.flat())].sort((a, b) => a - b);

describe(`${AC[5]} 20 seeded explorer runs reach every node and ending of the village`, () => {
  it(`${AC[5]} the village's 40 nodes and 3 endings are all entered, and it passes story.reach`, async () => {
    const graph = villageGraph();
    expect({ nodes: graph.nodes.length, endings: graph.endings.length, speakers: graph.speakers.length }, 'the village').toEqual(VILLAGE);
    const piece = villagePiece(graph);
    const runs = await explorerRuns(piece);
    expect(union(runs.map((r) => r.entered.at(-1)!)), 'the nodes some run enters').toEqual(count(VILLAGE.nodes));
    expect(union(runs.map((r) => r.endings.at(-1)!)), 'the endings some run enters').toEqual(count(VILLAGE.endings));
    const reach = judgeRule(piece, STEPS, 'story.reach', RULE, VILLAGE_ITEM);
    expect([reach.verdict, reach.fails, reach.raw['runs']], `story.reach on the village: ${JSON.stringify(reach.raw).slice(0, 1500)}`).toEqual(['PASS', [], RUNS]);
  }, TIMEOUT);

  it(`${AC[5]} a planted graph whose last choice needs bell = 1, which no effect sets, fails story.reach, naming the node`, () => {
    const reach = judgeRule(villagePiece(villageGraph({ smithNeverRings: true })), STEPS, 'story.reach', RULE, VILLAGE_ITEM);
    expect([reach.verdict, reach.fails], `story.reach on the silent bell: ${JSON.stringify(reach.raw).slice(0, 1500)}`).toEqual(['FAIL', [{ graph: 0, node: BELL_NODE }, { graph: 0, ending: BELL_ENDING }]]);
  }, TIMEOUT);
});
