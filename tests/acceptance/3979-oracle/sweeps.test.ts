import { describe, it } from 'vitest';
import { TIMEOUT, binOf, none, useBuilds, useTemp, type Vec3 } from '../213/helpers.ts';
import { CRITERIA, askCases, cubeLattice, sweepBytes, type Case } from './helpers.ts';

const ID = CRITERIA[1];
useBuilds(['show']);
const temp = useTemp();

const ROW = 'row';
const LENGTH = 10;
const SHAPES = [
  { name: 'box', shape: 2, size: (h: number): Vec3 => [h, h, h] },
  { name: 'sphere', shape: 0, size: (h: number): Vec3 => [h, 0, 0] },
  { name: 'capsule', shape: 1, size: (h: number): Vec3 => [h / 2, h / 2, 0] },
] as const;

const along = (from: Vec3, dir: Vec3): [Vec3, Vec3] => [from, [from[0] + dir[0] * LENGTH, from[1] + dir[1] * LENGTH, from[2] + dir[2] * LENGTH]];
const downThrough = (c: Vec3): [Vec3, Vec3] => along([c[0], c[1] + LENGTH / 2, c[2]], [0, -1, 0]);

describe(`${ID} (oracle: TestSweepBuildBasic) a box, sphere or capsule swept inside a step reports exactly the bodies it passes through`, () => {
  it(`${ID} box, sphere and capsule sweeps of length 10 at a row of four cubes, asked through physics.query_sync@1 in step 1: above the row none, down through a cube that cube alone, down between two neighbours at h 1.5 both, along the row all four`, () => {
    const row = cubeLattice(4, 1, 1);
    const cases: Case[] = SHAPES.flatMap((s) => {
      const sweep = (h: number, [from, to]: [Vec3, Vec3]) => (w: number): Buffer => sweepBytes(w, s.shape, s.size(h), from, to);
      return [
        { name: `${s.name} hit none: from (-1, 2, 0.5) along +x`, request: sweep(0.5, along([-1, 2, 0.5], [1, 0, 0])), want: [] },
        ...row.centres.map((c, i) => ({ name: `${s.name} hit ${row.ids[i]}: down through its centre`, request: sweep(0.5, downThrough(c)), want: [row.ids[i]!] })),
        ...row.centres.slice(1).map((c, i) => {
          const p = row.centres[i]!;
          return { name: `${s.name} hit ${row.ids[i]} and ${row.ids[i + 1]}: down through their midpoint at h 1.5`, request: sweep(1.5, downThrough([(p[0] + c[0]) / 2, (p[1] + c[1]) / 2, (p[2] + c[2]) / 2])), want: [row.ids[i]!, row.ids[i + 1]!] };
        }),
        { name: `${s.name} hit all: from (-1, 0.5, 0.5) along +x`, request: sweep(0.5, along([-1, 0.5, 0.5], [1, 0, 0])), want: row.ids },
      ];
    });
    none(askCases(binOf('show'), temp(), 'Sweep row', ROW, row.world, cases, 'the sweep row'), 'the sweeps at the row');
  }, TIMEOUT);
});
