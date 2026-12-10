import { describe, it } from 'vitest';
import { TIMEOUT, binOf, none, rayBytes, useBuilds, useTemp, type Vec3 } from '../213/helpers.ts';
import { CRITERIA, askCases, cubeLattice, type Case } from './helpers.ts';

const ID = CRITERIA[1];
useBuilds(['show']);
const temp = useTemp();

const ROW = 'row';
const LENGTH = 10;

describe(`${ID} (oracle: TestRaycastBuildBasic) a ray asked inside a step reports exactly the bodies along it`, () => {
  it(`${ID} rays of length 10 at a row of four cubes, asked through physics.query_sync@1 in step 1: the ray above the row hits none, each ray down through a cube hits that cube alone, the ray along the row hits all four`, () => {
    const row = cubeLattice(4, 1, 1);
    const ray = (from: Vec3, dir: Vec3) => (w: number): Buffer => rayBytes(w, -1, LENGTH, from, dir);
    const cases: Case[] = [
      { name: 'hit none: from (-1, 2, 0.5) along +x', request: ray([-1, 2, 0.5], [1, 0, 0]), want: [] },
      ...row.centres.map((c, i) => ({ name: `hit ${row.ids[i]}: down from 5 m above its centre`, request: ray([c[0], c[1] + LENGTH / 2, c[2]], [0, -1, 0]), want: [row.ids[i]!] })),
      { name: 'hit all: from (-1, 0.5, 0.5) along +x', request: ray([-1, 0.5, 0.5], [1, 0, 0]), want: row.ids },
    ];
    none(askCases(binOf('show'), temp(), 'Raycast row', ROW, row.world, cases, 'the raycast row'), 'the rays at the row');
  }, TIMEOUT);
});
