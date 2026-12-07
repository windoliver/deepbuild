import { describe, expect, it } from 'vitest';
import { centre, inside, readNav, type Kind, type Nav } from './graph.ts';
import { AC, TIMEOUT, bakeNav, failuresOf, graphBytes, passedWrong, physics, prebuild, reach, samePoint, show, type Plant } from './helpers.ts';
import { ON_A, ON_B, PIT, footprintOf, pitLevel, pitParams } from './level.ts';

prebuild();

const A = footprintOf(PIT['floor_a']!);
const B = footprintOf(PIT['floor_b']!);
const KINDS: Kind[] = ['walk', 'jump', 'drop', 'gap'];
const across = (g: Nav, from: typeof A, to: typeof B) =>
  g.links.filter((l) => inside(centre(g, l.a), from) && inside(centre(g, l.b), to) && Math.abs(g.nodes[l.a]!.floor) < 0.13 && Math.abs(g.nodes[l.b]!.floor) < 0.13);

async function typed(airJumps: number, plant?: Plant): Promise<Nav> {
  const g = readNav(await graphBytes(pitParams(airJumps), pitLevel(), plant));
  expect(g.version, `with links and an arc the job writes typed links, nav.graph@2 or @3, not @${g.version}`).toBeGreaterThanOrEqual(2);
  return g;
}

describe(`${AC[10]} gap links across a 3.5 m pit from an arc of 3 m/s and 1 m: none without an air jump, one each way with presses 2 with one`, () => {
  it(`${AC[10]} air_jumps 0 writes no link across the pit (reach 2.71 m under the 4.26 m needed), and air_jumps 1 writes nav.graph@3 with a one-way gap link from each floor to the other with presses 2 (reach 4.62 m), which nav.reach follows`, async () => {
    const w = pitLevel();
    const none = await typed(0);
    expect([...across(none, A, B), ...across(none, B, A)].map((l) => [l.a, l.b, l.kind]), 'no link joins the two floors with air_jumps 0').toEqual([]);
    const g = await bakeNav(pitParams(1), w, 3);
    const there = across(g, A, B);
    const back = across(g, B, A);
    expect([there.length > 0, back.length > 0], 'gap links go from each floor to the other').toEqual([true, true]);
    expect([...new Set([...there, ...back].map((l) => `${l.kind} ${l.presses}`))], 'every link across is a gap link with presses 2').toEqual(['gap 2']);
    const [r] = physics([reach({ world: w, graph: g, starts: [ON_A], goals: [ON_B], kinds: KINDS })]);
    expect(passedWrong(r!, 'the goal across the pit'), 'nav.reach follows the gap link').toEqual([]);
  }, TIMEOUT);

  it(`${AC[10]} a planted baker that leaves out the air jump (no_air_jump) writes no link across, so nav.reach fails the goal across, naming it`, async () => {
    const w = pitLevel();
    const g = await typed(1, 'no_air_jump');
    expect(across(g, A, B).map((l) => [l.a, l.b, l.kind]), 'the planted baker writes no link across').toEqual([]);
    const [r] = physics([reach({ world: w, graph: g, starts: [ON_A], goals: [ON_B], kinds: KINDS })]);
    expect(r!['verdict'], `nav.reach fails the goal across: ${show(r)}`).toBe('FAIL');
    expect(failuresOf(r!).some((f) => samePoint(f['goal'], ON_B)), `a failure names the goal ${show(ON_B)}: ${show(r!['failures'])}`).toBe(true);
  }, TIMEOUT);
});
