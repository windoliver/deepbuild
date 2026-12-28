import { describe, expect, it } from 'vitest';
import { physics, prebuild, world } from '../2009/helpers.ts';
import { ROAD, gridItems } from './fixtures.ts';
import { AC, TIMEOUT, arr, brief, docId, none, obj, presented, rowOf, rows, run, scenarioOf, scene, show, useFolders, useShow, type JsonObject, type Planted } from './helpers.ts';
import { FOOTWAYS, walkFaults, walkOf, type Walk } from './walk.ts';

prebuild();
const bin = useShow();
const folder = useFolders();
const DOC = docId(5);

function builtWalk(crossings: boolean, planted?: Planted): Walk {
  const [shown, built] = run(bin(), scenarioOf(folder(), [DOC], [show(DOC, scene('Four blocks of streets', gridItems(crossings))), rows(DOC, [ROAD], ['road'])], planted));
  presented(shown!, 'the grid of streets');
  return walkOf(obj(rowOf(built!, ROAD)['road'], 'the row\'s road'));
}
function reached(walk: Walk, crossings: boolean): { verdict: string; joined: boolean[]; failed: string[]; raw: JsonObject } {
  const town = world({ shapes: { paving: { kind: 'mesh', from: { item: ROAD } } }, bodies: { paving: { kind: 'static', shapes: [{ shape: 'paving' }] } } });
  const points = FOOTWAYS.map((f) => [...f.at]);
  const [reply] = physics([{ call: 'reach', scene: { ...scene('Four blocks of streets', gridItems(crossings)), worlds: { town } }, world: 'town', graph: walk.base64, starts: points, goals: points }]);
  expect(reply!['ok'], `nav.reach reads the walk graph: ${brief(reply)}`).toBe(true);
  return {
    verdict: String(reply!['verdict']), raw: reply!,
    joined: arr(obj(reply!['result'], 'the result')['pairs'], 'the pairs').map((p) => obj(p, 'a pair')['reachable'] === true),
    failed: arr(reply!['failures'], 'the failures').map((f) => JSON.stringify([obj(f, 'a failure')['start']!, obj(f, 'a failure')['goal']!])).sort(),
  };
}

describe(`${AC[5]} the walk graph of a grid of streets crosses a carriageway only at a crossing`, () => {
  it(`${AC[5]} with crossings at six streets nav.reach finds every pavement from every other, every link but a crossing's stays off the carriageways, and with the crossings removed it finds no route from one block to another and names them`, () => {
    const walk = builtWalk(true);
    none(walkFaults(walk), 'the walk graph keeps to pavements and crossings, linked where they share an edge');
    const all = reached(walk, true);
    expect([all.verdict, all.joined.length, all.joined.every(Boolean)], `every pavement is reached from every other: ${brief(all.raw, 3000)}`).toEqual(['PASS', FOOTWAYS.length ** 2, true]);

    const cut = reached(builtWalk(false), false);
    const pairs = FOOTWAYS.flatMap((a) => FOOTWAYS.map((b) => ({ a, b })));
    expect(cut.verdict, 'without crossings nav.reach fails').toBe('FAIL');
    expect(cut.joined, 'without crossings a pavement reaches those of its own block alone').toEqual(pairs.map((p) => p.a.block === p.b.block));
    expect(cut.failed, 'nav.reach names each start and goal in two blocks').toEqual(pairs.filter((p) => p.a.block !== p.b.block).map((p) => JSON.stringify([p.a.at, p.b.at])).sort());
  }, TIMEOUT);

  it(`${AC[5]} the planted graph that links pavements across a kerb mid-block fails, naming the link`, () => {
    const faults = walkFaults(builtWalk(true, 'road_walk_links_mid_block'));
    expect(faults.some((f) => /^link \d+ from node \d+ at .* to node \d+ at .* joins two pavements that share no edge$/.test(f)), `a fault names the link: ${faults.slice(0, 5).join('; ') || 'there is none'}`).toBe(true);
  }, TIMEOUT);
});
