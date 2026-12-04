import { describe, expect, it } from 'vitest';
import { MERLON_SITES, MERLON_TOPS, twoMerlonWall } from './castle.ts';
import { bounds, components, glb, watertightFailures } from './fixtures/planted/mesh.mjs';
import { bondKey, fractureOf } from './fracture.ts';
import { AC, TIMEOUT, hubOf, mustBeDone, proof, runJob, writeInput } from './helpers.ts';

const near = (a: number[], b: number[], tol = 1e-3): boolean => a.every((v, i) => Math.abs(v - b[i]!) <= tol);

describe(`${AC[6]} a Voronoi cell spanning two merlons gives two pieces, each with its own hull, bonded only where it touches`, () => {
  it(`${AC[6]} on a wall with two merlons, the cell of the site above them gives one piece per merlon top, each hull within its own merlon, each bonded to the wall below and not to the other`, async () => {
    const hub = await hubOf(['fracture']);
    const wall = writeInput(hub, 'two-merlons.glb', glb([twoMerlonWall()]));
    const run = await runJob(hub, 'fracture', { method: 'voronoi', sites: MERLON_SITES, seed: 1, hulls: { max_points: 32 } }, [{ name: 'mesh', path: wall.path }]);
    const d = await mustBeDone(hub, run, 'the fracture of the two-merlon wall', ['pieces', 'fracture', 'source']);
    const f = fractureOf(d, 'the fracture of the two-merlon wall');
    proof('ac6-merlons.json', { reply: run.outcome.value, fracture: f.raw });
    const top = f.pieces.filter((p) => p.cell === 0);
    const rest = f.pieces.filter((p) => p.cell === 1);
    expect([top.length, rest.length], 'the cell above the merlons gives two pieces, the cell below one').toEqual([2, 1]);
    const merlons = MERLON_TOPS.map((m) => top.find((p) => { const b = bounds(p.mesh.positions); return near(b.min, m.min) && near(b.max, m.max); }));
    expect(merlons.map((p) => p?.name ?? null), `one top piece fills each merlon above the cells' boundary at 2.1 m: ${top.map((p) => JSON.stringify(bounds(p.mesh.positions))).join('; ')}`).not.toContain(null);
    for (const [i, p] of merlons.entries()) {
      expect(watertightFailures(p!.mesh, `piece ${p!.name}`), `piece ${p!.name} is closed`).toEqual([]);
      expect(components(p!.mesh), `piece ${p!.name} is one connected part`).toBe(1);
      const own = MERLON_TOPS[i]!;
      expect(p!.hull.every((q) => q.every((v, k) => v >= own.min[k]! - 1e-3 && v <= own.max[k]! + 1e-3)), `piece ${p!.name}'s hull lies within its own merlon top: ${JSON.stringify(p!.hull)}`).toBe(true);
    }
    const below = rest[0]!.name;
    expect(f.bonds.map((b) => bondKey(b.a, b.b)).sort(), 'the bonds join each merlon top to the wall below, where they touch, and never the two tops').toEqual(merlons.map((p) => bondKey(p!.name, below)).sort());
  }, TIMEOUT);
});
