import { describe, expect, it } from 'vitest';
import { TIMEOUT, bakeLogic, failuresOf, graphBytes, pairsOf, physics, prebuild, samePoint, show, stagedPiece, type JsonObject } from '../271/helpers.ts';
import { AC } from './helpers.ts';
import { END_A, GOAL, START, nearestReached, nodeUnder, pitParams, pitWorld, reachedFrom, readNav, type Kind, type Nav } from './pit.ts';

prebuild();
const OPEN = 400;
const CLOSED = 500;
const WITH_RIDE: Kind[] = ['walk', 'jump', 'drop', 'ride'];
const WITHOUT_RIDE: Kind[] = ['walk', 'jump', 'drop'];

function overlaid(g: Nav): JsonObject {
  const ride = g.links.findIndex((l) => l.kind === 'ride' && l.a === nodeUnder(g, END_A));
  expect(ride, 'the graph holds the ride link from the near end').toBeGreaterThanOrEqual(0);
  const { bake } = bakeLogic(stagedPiece({
    id: 'pit', writes: { open: { type: 'i32', count: g.links.length } }, init: {},
    stages: [{ step: 360, array: 'open', values: new Map([[ride, 1]]) }, { step: 480, array: 'open', values: new Map([[ride, 0]]) }],
    assets: [g.bytes],
  }), CLOSED + 20);
  return bake;
}
const reachCall = (g: Nav, kinds: Kind[], bake: JsonObject): JsonObject => ({
  call: 'reach', world: pitWorld(), graph: g.bytes.toString('base64'), starts: [[...START]], goals: [[...GOAL]], kinds, link_overlay: 'pit.open', at: [OPEN, CLOSED], bake,
});

describe(`${AC[6]} nav.reach follows a ride link one way, only while the piece's overlay opens it`, () => {
  it(`${AC[6]} the goal past the pit passes at a step where the overlay opens the ride link and fails at a step where it is closed, naming the step`, async () => {
    const g = readNav(await graphBytes(pitParams(), pitWorld()));
    const [r] = physics([reachCall(g, WITH_RIDE, overlaid(g))]);
    const at = (step: number) => pairsOf(r!).filter((p) => p['step'] === step).map((p) => p['reachable']);
    expect([at(OPEN), at(CLOSED)], `reachable at step ${OPEN}, unreachable at step ${CLOSED}: ${show(r)}`).toEqual([[true], [false]]);
    const f = failuresOf(r!);
    expect(f.filter((x) => x['step'] === OPEN), `no failure at step ${OPEN}`).toEqual([]);
    expect(f.some((x) => x['step'] === CLOSED && samePoint(x['start'], START) && samePoint(x['goal'], GOAL)), `a failure at step ${CLOSED} names the start and the goal: ${show(f)}`).toBe(true);
  }, TIMEOUT);

  it(`${AC[6]} with kinds that leave out ride it fails at every step, naming the start, the goal and the nearest node`, async () => {
    const g = readNav(await graphBytes(pitParams(), pitWorld()));
    const nearest = nearestReached(g, reachedFrom(g, nodeUnder(g, START), WITHOUT_RIDE), GOAL);
    const [r] = physics([reachCall(g, WITHOUT_RIDE, overlaid(g))]);
    expect(r!['verdict'], `nav.reach fails: ${show(r)}`).toBe('FAIL');
    const f = failuresOf(r!);
    expect([OPEN, CLOSED].map((step) => f.some((x) => x['step'] === step && samePoint(x['start'], START) && samePoint(x['goal'], GOAL) && nearest.includes(Number(x['nearest'])))),
      `a failure at each step names the start, the goal and a nearest node among ${show(nearest)}: ${show(f)}`).toEqual([true, true]);
  }, TIMEOUT);
});
