import { describe, expect, it } from 'vitest';
import { centre } from './graph.ts';
import { AC, TIMEOUT, bake, hexNamed, passedWrong, physics, prebuild, reachCall, refusedNaming } from './helpers.ts';
import { facesHeight, facesParams, facesPlate, type V3 } from './level.ts';
import { claimsBothTriples, otherMachineMisses, writeJobFor } from './triples.ts';

prebuild();

const at = (x: number, z: number): V3 => [x, facesHeight(x, z), z];

describe(`${AC[9]} a terrain plate bakes the grid form from its heights: up the 0.5 m a metre east face and not the 1 m a metre north face`, () => {
  it(`${AC[9]} baked as a grid at 1 m with slope 35° and climb 0.6 m, cells link up the east face and none up the north face; one changed height sample changes the source, and nav.reach refuses the old graph naming both hashes`, async () => {
    const p = facesPlate();
    const g = await bake(facesParams(), p);
    expect([g.form, Number(g.cell.toFixed(3))], 'the plate bakes to the grid form at 1 m').toEqual(['grid', 1]);
    const east = g.links.filter((l) => {
      const [a, b] = [centre(g, l.a), centre(g, l.b)];
      return a[0] > 2 && b[0] > 2 && Math.abs(a[2] - b[2]) < 1e-6 && Math.abs(a[2]) < 1.5 && Math.abs(Math.abs(l.rise) - 0.5) <= 1e-3;
    });
    expect(east.length, 'cells link up the east face, each link rising 0.5 m').toBeGreaterThan(0);
    const north = g.links.filter((l) => centre(g, l.a)[2] < -2 || centre(g, l.b)[2] < -2);
    expect(north.map((l) => [centre(g, l.a), centre(g, l.b)]).slice(0, 4), 'no link reaches a cell on the north face').toEqual([]);
    const [up] = physics([reachCall({ plate: p, graph: g, starts: [at(0.5, 0.5)], goals: [at(7.5, 0.5)] })]);
    expect(passedWrong(up!, 'the plate, up the east face'), 'nav.reach finds the route up the east face').toEqual([]);

    const bumped = facesPlate(true);
    const changed = await bake(facesParams(), bumped);
    expect(changed.source, 'one changed height sample changes the graph\'s source').not.toBe(g.source);
    const [stale] = physics([reachCall({ plate: bumped, graph: g, starts: [at(0.5, 0.5)], goals: [at(7.5, 0.5)] })]);
    expect(refusedNaming(stale!, [hexNamed(g.source), hexNamed(changed.source)], 'the old graph on the changed plate'), 'nav.reach refuses the old graph as stale, naming both hashes').toEqual([]);
  }, TIMEOUT);

  it(`${AC[9]} the plate's graph is the same bytes on macOS arm64 and Linux x86_64; without those bytes the test is INCONCLUSIVE`, async () => {
    await claimsBothTriples();
    const p = facesPlate();
    const here = (await bake(facesParams(), p)).bytes;
    writeJobFor('plate-faces', facesParams(), p);
    expect(otherMachineMisses({ plate: here }), 'the Linux x86_64 plate graph is this machine\'s bytes').toEqual([]);
  }, TIMEOUT);
});
