import { expect, test } from 'vitest';
import { decodePng, type Image } from '../467/helpers.ts';
import { MASKS, T_JUNCTION, basePng, transitionsJob } from '../195/jobs/fixtures.ts';
import {
  checkFailures, indexOf, namesNumber, namesPair, pixelAt, pixelChecks, rowsOf, run, same, tileImages,
} from '../195/jobs/helpers.ts';

const rules = 'corners_and_sides';
const pairs: [string, string][] = [['floor', 'wall'], ['floor', 'water'], ['wall', 'water']];
const bases = { floor: basePng('floor', 11, 16, 16), wall: basePng('wall', 17, 16, 16), water: basePng('water', 23, 16, 16) };
const job = transitionsJob(bases, pairs, rules, 195);
const kind = 'tiles.transitions';

function labels(mask: number, a: string, b: string) {
  const sides = mask & 0b01010101;
  const cornersBesideSides = (sides << 1) | (sides >> 1) | ((sides & 1) << 7);
  const visible = mask & ~cornersBesideSides;
  return Array.from({ length: 8 }, (_, i) => visible & (1 << i) ? b : a);
}

function pixelsFromSecondBase(name: string, tile: Image, a: Image, b: Image) {
  expect([tile.width, tile.height], name).toEqual([16, 16]);
  let count = 0;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const p = pixelAt(tile, x, y);
    if (same(p, pixelAt(b, x, y))) count++;
    else if (!same(p, pixelAt(a, x, y))) expect.fail(`${name} at (${x}, ${y}) has ${p} from neither base`);
  }
  return count;
}

test('AC3 #195.7f0820ce corners_and_sides cuts 47 masks per floor, wall and water pair, and coverage names a missing T-junction', async () => {
  const result = await run(kind, job);
  const rows = rowsOf(result, kind);
  const { coverageHolds } = await pixelChecks();
  expect(rows).toHaveLength(3 * 47);
  expect(coverageHolds(indexOf(rows), rules, pairs)).toEqual([]);
  expect(await checkFailures(kind, job, result)).toEqual({});

  const planted = await run(kind, job, 'rules_without_t_junction');
  const incomplete = indexOf(rowsOf(planted, kind));
  const reports = await checkFailures(kind, job, planted);
  for (const pair of pairs) {
    expect(incomplete).not.toHaveProperty([`${pair.join('.')}.${T_JUNCTION}`]);
    const failures = coverageHolds(incomplete, rules, [pair]);
    for (const messages of [failures, reports['tiles.coverage'] ?? []]) {
      expect(messages.some(m => m.startsWith('tiles.missing_mask') && namesPair(m, pair) && namesNumber(m, T_JUNCTION)), messages.join('\n')).toBe(true);
    }
  }

  const tiles = tileImages(result, rows, kind);
  const sources = Object.fromEntries(Object.entries(bases).map(([name, png]) => [name, decodePng(png)]));
  for (const [a, b] of pairs) {
    const group = rows.filter(row => row.pair[0] === a && row.pair[1] === b);
    expect(group.map(row => row.mask), `${a}.${b}`).toEqual(MASKS[rules]);
    for (const row of group) {
      const { name, mask } = row;
      expect(name).toBe(`${a}.${b}.${mask}`);
      expect.soft(row, name).toMatchObject({ pair: [a, b], terrain: a, labels: labels(mask, a, b) });
      const count = pixelsFromSecondBase(name, tiles[name]!, sources[a]!, sources[b]!);
      expect(count > 0, `${name} uses ${b} for a nonempty mask`).toBe(mask !== 0);
      expect.soft(count, `${name} retains ${a} pixels`).toBeLessThan(16 * 16);
    }
  }
});
