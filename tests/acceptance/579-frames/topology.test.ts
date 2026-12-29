import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CLEAN, CRITERIA, FIRST, MIXES_ON_COUNTS, SECOND, TIMEOUT, halfwayFailures, showHalfway, topologyTableFailures, useEvidence, useShows, writeMeshes,
} from './helpers.ts';

const ID = CRITERIA.topology;
const shows = useShows([CLEAN, MIXES_ON_COUNTS]);
const evidence = useEvidence();

function halfwaySquareFailures(bin: string): string[] {
  const ev = evidence();
  const store = join(ev, 'store');
  const table = writeMeshes(bin, ev, store, [FIRST, SECOND]);
  const counts = [FIRST, SECOND].map((m) => [m.positions.length, m.indices.length / 3]);
  return [
    ...(JSON.stringify(counts) === JSON.stringify([[4, 2], [4, 2]]) ? [] : [`the frames hold ${JSON.stringify(counts)} vertices and triangles, not 4 and 2 each`]),
    ...topologyTableFailures(table),
    ...halfwayFailures(showHalfway(bin, ev, store, table.key)),
  ];
}

describe(`${ID} two frames of a 1 m square with equal counts and different index buffers never mix under interpolate: linear`, () => {
  it(`${ID} halfway between the frames a reader shows the first frame's square unchanged, the topology hashes differing`, () => {
    expect(halfwaySquareFailures(shows.bin(CLEAN))).toEqual([]);
  }, TIMEOUT);

  it(`${ID} a planted reader that mixes on equal counts shows a square of side 0.707 m turned 45° and fails, naming both frames`, () => {
    const failures = halfwaySquareFailures(shows.bin(MIXES_ON_COUNTS));
    expect(failures.some((f) => f.includes('between frames 0 and 1') && f.includes('side 0.707 m turned 45°')), `a failure naming frames 0 and 1; the failures are ${JSON.stringify(failures).slice(0, 3000)}`).toBe(true);
  }, TIMEOUT);
});
