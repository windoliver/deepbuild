import { describe, expect, it } from 'vitest';
import { cellIndex, nearestReached, nodeAt, nodesIn, searchFrom, type Graph } from './graph.ts';
import { AC, TIMEOUT, bake, bakeLogic, crossingsOf, failuresOf, logicPiece, pairsOf, physics, prebuild, reachCall, refusedNaming, samePoint, show, valueNamed, type JsonObject } from './helpers.ts';
import { GATE, GOALS, START, THIRD, gridParams, level, type V3 } from './level.ts';
import { searchedPath } from './paths.ts';

prebuild();

const AT = 600;
const STEPS = AT + 5;
const goals = GOALS.map((x) => x.at);

function rules(g: Graph, count: number, path?: V3[]): JsonObject {
  const gate = nodesIn(g, GATE);
  expect(gate.length, 'the gate holds nodes to block').toBeGreaterThan(0);
  return logicPiece({
    id: 'rules',
    writes: { blocked: { type: 'i32', count }, ...(path ? { to_goal_3: { type: 'vec3' as const, count: path.length } } : {}) },
    init: path ? { to_goal_3: path } : {},
    from: { step: AT, array: 'blocked', values: new Map(gate.filter((i) => i < count).map((i) => [i, 1])) },
    assets: [g.bytes],
  });
}

function throughGate(g: Graph, path: V3[]): number {
  const index = cellIndex(g);
  const gate = new Set(nodesIn(g, GATE));
  for (let s = 0; s < path.length - 1; s++) {
    const [a, b] = [path[s]!, path[s + 1]!];
    for (let t = 0; t <= 64; t++) {
      const p: V3 = [a[0] + ((b[0] - a[0]) * t) / 64, a[1] + ((b[1] - a[1]) * t) / 64, a[2] + ((b[2] - a[2]) * t) / 64];
      const n = nodeAt(g, p, index);
      if (n !== undefined && gate.has(n)) return s;
    }
  }
  throw Error('the path to the third goal never crosses the gate: the fixture doesn\'t route through it');
}

describe(`${AC[8]} an overlay a logic item writes blocks the gate at step 600: nav.reach skips the blocked nodes there, and the graph never changes`, () => {
  it(`${AC[8]} with the gate's nodes blocked from step 600, nav.reach fails at step 600 for the third goal, naming the step, the goal and the nearest node, and passes at step 599`, async () => {
    const w = level();
    const g = await bake(gridParams(), w);
    const gate = new Set(nodesIn(g, GATE));
    const nearest = nearestReached(g, searchFrom(g, nodeAt(g, START)!, (i) => !gate.has(i)), THIRD);
    const { bake: baked } = bakeLogic(rules(g, g.nodes.length), STEPS);
    const [r] = physics([reachCall({ world: w, graph: g, starts: [START], goals, overlay: 'rules.blocked', at: [AT - 1, AT], bake: baked })]);
    expect(r!['verdict'], `nav.reach fails at step ${AT}: ${show(r)}`).toBe('FAIL');
    const named = failuresOf(r!);
    expect(named.length, `one failure, the third goal at step ${AT}: ${show(named)}`).toBe(1);
    const f = named[0]!;
    expect([f['step'], samePoint(f['start'], START), samePoint(f['goal'], THIRD)], `the failure names step ${AT}, the start and the third goal: ${show(f)}`).toEqual([AT, true, true]);
    expect(nearest, `the failure names the node nearest the third goal that a search skipping the gate reaches: ${show(f)}`).toContain(Number(f['nearest']));
    const before = pairsOf(r!).filter((p) => p['step'] === AT - 1);
    expect(before.length === goals.length && before.every((p) => p['reachable'] === true), `at step ${AT - 1} every goal is reachable: ${show(pairsOf(r!))}`).toBe(true);
  }, TIMEOUT);

  it(`${AC[8]} a planted search that ignores the overlay routes through the gate, and its stored path fails at step 600, naming the segment`, async () => {
    const w = level();
    const g = await bake(gridParams(), w);
    const path = searchedPath(g, START, THIRD);
    const segment = throughGate(g, path);
    const { bake: baked } = bakeLogic(rules(g, g.nodes.length, path), STEPS);
    const [r] = physics([reachCall({ world: w, graph: g, starts: [START], goals: [GOALS[0]!.at, GOALS[1]!.at], paths: ['rules.to_goal_3'], overlay: 'rules.blocked', bake: baked })]);
    expect(r!['verdict'], `nav.reach fails the path through the closed gate: ${show(r)}`).toBe('FAIL');
    const crossings = crossingsOf(r!);
    expect(crossings.map((c) => [c['array'], c['step'], c['segment']]), `one crossing, at step ${AT}, naming the segment through the gate: ${show(crossings)}`).toEqual([['rules.to_goal_3', AT, segment]]);
  }, TIMEOUT);

  it(`${AC[8]} an overlay one node short is refused, naming both lengths`, async () => {
    const w = level();
    const g = await bake(gridParams(), w);
    const n = g.nodes.length;
    const { bake: baked } = bakeLogic(rules(g, n - 1), STEPS);
    const [r] = physics([reachCall({ world: w, graph: g, starts: [START], goals, overlay: 'rules.blocked', bake: baked })]);
    expect(refusedNaming(r!, [valueNamed(n), valueNamed(n - 1)], 'the short overlay'), `nav.reach refuses the overlay of ${n - 1} values for a graph of ${n} nodes`).toEqual([]);
  }, TIMEOUT);
});
