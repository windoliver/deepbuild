import { describe, it } from 'vitest';
import { TIMEOUT, binOf, none, useBuilds, useTemp, type Vec3 } from '../213/helpers.ts';
import { CRITERIA, askCases, cubeLattice, overlapBytes, type Case } from './helpers.ts';

const ID = CRITERIA[1];
useBuilds(['show']);
const temp = useTemp();

const LATTICE = 'lattice';

describe(`${ID} (oracle: TestOverlapBuildBasic) a box overlap asked inside a step reports exactly the bodies it holds`, () => {
  it(`${ID} box overlaps at a 2 × 2 × 2 lattice of cubes, asked through physics.query_sync@1 in step 1: the box away from the lattice holds none, each cube's own box that cube alone, the lattice's box all eight`, () => {
    const lattice = cubeLattice(2, 2, 2);
    const overlap = (half: number, at: Vec3) => (w: number): Buffer => overlapBytes(w, 2, [half, half, half], at);
    const cases: Case[] = [
      { name: 'empty results: the box from (-5, -5, -5) to (-4, -4, -4)', request: overlap(0.5, [-4.5, -4.5, -4.5]), want: [] },
      ...lattice.centres.map((c, i) => ({ name: `hit ${lattice.ids[i]}: its own box`, request: overlap(0.5, c), want: [lattice.ids[i]!] })),
      { name: 'multiple results: the box from (0, 0, 0) to (3, 3, 3)', request: overlap(1.5, [1.5, 1.5, 1.5]), want: lattice.ids },
    ];
    none(askCases(binOf('show'), temp(), 'Overlap lattice', LATTICE, lattice.world, cases, 'the overlap lattice'), 'the overlaps at the lattice');
  }, TIMEOUT);
});
