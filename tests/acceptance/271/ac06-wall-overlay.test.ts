import { describe, expect, it } from 'vitest';
import type { Kind, Nav } from './graph.ts';
import { AC, TIMEOUT, bakeLogic, bakeNav, crossingsOf, failuresOf, pairsOf, physics, prebuild, reach, refusedNaming, samePoint, show, stagedPiece, valueNamed, type JsonObject } from './helpers.ts';
import { wallLinkAt } from './judges.ts';
import { WALL_FAR, WALL_FOOT, WALL_GOAL, WALL_START, WALL_TOP, wallLevel, wallParams } from './level.ts';

prebuild();

const CLOSED = 300;
const OPEN = 301;
const STEPS = 305;
const ALL: Kind[] = ['walk', 'jump', 'drop', 'wall'];
const PATH = [WALL_FAR, WALL_FOOT, WALL_TOP];

const within = (count: number, pairs: [number, number][]): Map<number, number> => new Map(pairs.filter(([i]) => i < count));

function team(g: Nav, count: number): JsonObject {
  const wall = wallLinkAt(g, WALL_FOOT, WALL_TOP);
  const walk = g.links.findIndex((l) => l.kind === 'walk');
  return stagedPiece({
    id: 'team',
    writes: { open: { type: 'i32', count }, climb: { type: 'vec3', count: PATH.length } },
    init: { climb: PATH },
    stages: [
      { step: CLOSED, array: 'open', values: within(count, [[walk, 1]]) },
      { step: OPEN, array: 'open', values: within(count, [[walk, 1], [wall, 1]]) },
    ],
    assets: [g.bytes],
  });
}

describe(`${AC[6]} a wall link opens only where the brief's link_overlay says, at the steps it changes`, () => {
  it(`${AC[6]} with at at its default and no node overlay, the goal on the 3 m box fails at step 300, where link_overlay holds 0 for its wall link, and passes at step 301, where it holds 1`, async () => {
    const w = wallLevel();
    const g = await bakeNav(wallParams(), w, 2);
    const { bake } = bakeLogic(team(g, g.links.length), STEPS);
    const [r] = physics([reach({ world: w, graph: g, starts: [WALL_START], goals: [WALL_GOAL], kinds: ALL, link_overlay: 'team.open', bake })]);
    expect(r!['verdict'], `nav.reach fails while the wall link is closed: ${show(r)}`).toBe('FAIL');
    const named = failuresOf(r!);
    expect(named.some((f) => f['step'] === CLOSED && samePoint(f['start'], WALL_START) && samePoint(f['goal'], WALL_GOAL)), `a failure at step ${CLOSED} names the start and the goal: ${show(named)}`).toBe(true);
    expect(named.filter((f) => Number(f['step']) >= OPEN), `no failure from step ${OPEN} on`).toEqual([]);
    const at = (step: number) => pairsOf(r!).filter((p) => p['step'] === step).map((p) => p['reachable']);
    expect([at(CLOSED), at(OPEN)], `the goal is unreachable at step ${CLOSED} and reachable at step ${OPEN}: ${show(pairsOf(r!))}`).toEqual([[false], [true]]);
  }, TIMEOUT);

  it(`${AC[6]} a stored path that takes the wall link fails at step 300, naming the array, the step and the segment, and passes at step 301`, async () => {
    const w = wallLevel();
    const g = await bakeNav(wallParams(), w, 2);
    const { bake } = bakeLogic(team(g, g.links.length), STEPS);
    const [r] = physics([reach({ world: w, graph: g, starts: [WALL_START], goals: [WALL_START], kinds: ALL, link_overlay: 'team.open', paths: ['team.climb'], bake })]);
    const crossings = crossingsOf(r!).map((c) => [c['array'], c['step'], c['segment']]);
    expect(crossings, `a crossing names team.climb, step ${CLOSED} and the wall segment 1: ${show(r)}`).toContainEqual(['team.climb', CLOSED, 1]);
    expect(crossings.filter((c) => Number(c[1]) >= OPEN), `no crossing from step ${OPEN} on`).toEqual([]);
  }, TIMEOUT);

  it(`${AC[6]} a link_overlay one link short is refused, naming both lengths`, async () => {
    const w = wallLevel();
    const g = await bakeNav(wallParams(), w, 2);
    const n = g.links.length;
    const { bake } = bakeLogic(team(g, n - 1), STEPS);
    const [r] = physics([reach({ world: w, graph: g, starts: [WALL_START], goals: [WALL_GOAL], kinds: ALL, link_overlay: 'team.open', bake })]);
    expect(refusedNaming(r!, [valueNamed(n), valueNamed(n - 1)], 'the short link_overlay'), `nav.reach refuses ${n - 1} values for ${n} links`).toEqual([]);
  }, TIMEOUT);

  it(`${AC[6]} with a brief that names no link_overlay the goal fails at every step, though the piece writes 1 for the wall link`, async () => {
    const w = wallLevel();
    const g = await bakeNav(wallParams(), w, 2);
    const { bake } = bakeLogic(team(g, g.links.length), STEPS);
    const [r] = physics([reach({ world: w, graph: g, starts: [WALL_START], goals: [WALL_GOAL], kinds: ALL, at: [CLOSED, OPEN, OPEN + 1], bake })]);
    expect(r!['verdict'], `nav.reach fails: ${show(r)}`).toBe('FAIL');
    expect(pairsOf(r!).map((p) => [p['step'], p['reachable']]), 'the goal is unreachable at each step').toEqual([[CLOSED, false], [OPEN, false], [OPEN + 1, false]]);
  }, TIMEOUT);
});
