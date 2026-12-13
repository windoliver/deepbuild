import { expect, it } from 'vitest';
import { MASKS, T_JUNCTION, basePng, sha256, transitionsJob } from '../195/jobs/fixtures.ts';
import {
  checkFailures, expectedNames, indexOf, jobTool, namesPair, pixelAt, pixelChecks, rowsOf, run, tileImages,
} from '../195/jobs/helpers.ts';
import { decodePng } from '../467/helpers.ts';

const kind = 'tiles.transitions';
const bases = Object.fromEntries(['floor', 'wall', 'water'].map((name, i) => [name, basePng(name, 195 + i, 16, 16)]));
const pairs: [string, string][] = [['floor', 'wall'], ['floor', 'water'], ['wall', 'water']];

for (const { rules, count, plant, missing, kept } of [
  { rules: 'corners_and_sides', count: 47, plant: 'rules_without_t_junction', missing: T_JUNCTION, kept: MASKS.corners_and_sides.filter((m) => m !== T_JUNCTION) },
  { rules: 'edges_6', count: 64, plant: 'four_edges_only', missing: 16, kept: MASKS.sides },
] as const) {
  const job = transitionsJob(bases, pairs, rules, 5486);

  it(`AC3 #195.7f0820ce ${rules} covers ${count} masks per floor, wall and water pair and reports mask ${missing} for ${plant}`, async () => {
    const { coverageHolds } = await pixelChecks();
    const planted = await run(kind, job, plant);
    const incomplete = rowsOf(planted, plant);
    const wanted = expectedNames(pairs, rules, kept).sort();
    expect(incomplete.map((r) => r.name).sort()).toEqual(wanted);
    const files = Object.keys(planted.outputs).filter((name) => name.startsWith('tile.'));
    expect(files.sort()).toEqual(wanted.map((name) => `tile.${name}`));
    const failures = coverageHolds(indexOf(incomplete), rules, pairs);
    expect((await checkFailures(kind, job, planted))['tiles.coverage']).toEqual(failures);
    for (const pair of pairs) {
      const failure = failures.find((message) => namesPair(message, pair));
      expect(failure, pair.join('.')).toMatch(new RegExp(`^tiles\\.missing_mask:.*\\bmask ${missing}\\b`));
    }

    const result = await run(kind, job);
    const rows = rowsOf(result, rules);
    expect(rows.map((r) => r.name).sort()).toEqual(expectedNames(pairs, rules).sort());
    const tiles = tileImages(result, rows, rules);
    expect((await jobTool(kind)).checks).toEqual(expect.arrayContaining(['tiles.coverage', 'tiles.transitions.edges']));
    expect(await checkFailures(kind, job, result)).toEqual({});
    expect(coverageHolds(indexOf(rows), rules, pairs)).toEqual([]);

    for (const [a, b] of pairs) {
      const group = rows.filter((row) => row.pair[0] === a && row.pair[1] === b);
      expect(group, `${a}.${b}`).toHaveLength(count);
      expect(new Set(group.map((r) => sha256(tiles[r.name]!.rgba))).size, `${a}.${b} distinct tiles`).toBe(count);
      for (const row of group) {
        const { name, mask } = row;
        expect(name).toBe(`${a}.${b}.${mask}`);
        if (rules === 'edges_6') {
          const edges = Array.from({ length: 6 }, (_, i) => mask & (1 << i) ? b : a);
          expect(row, name).toMatchObject({ terrain: mask === 63 ? b : a, edges });
        } else {
          const labels = Array.from({ length: 8 }, (_, i) => {
            if (!(mask & (1 << i))) return a;
            if (i % 2 === 0) return b;
            const sides = (1 << (i - 1)) | (1 << ((i + 1) % 8));
            return mask & sides ? a : b;
          });
          expect(row, name).toMatchObject({ terrain: a, labels });
          if (mask === 255) expect(pixelAt(tiles[name]!, 8, 8), name).toEqual(pixelAt(decodePng(bases[a]!), 8, 8));
        }
      }
    }
  });
}
