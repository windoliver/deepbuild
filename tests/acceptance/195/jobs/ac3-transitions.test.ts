// AC3 #195.7f0820ce: tiles.transitions from floor, wall and water base tiles with corners_and_sides makes 47 tiles for
// each of the three pairs, and tiles.coverage passes; a planted rule set missing the T-junction mask fails
// tiles.coverage, naming the pair and that mask; and with edges_6 it makes 64 tiles a pair, while a planted job that
// makes only the 16 four-edge masks fails, naming the first six-edge mask. README: The surface under test; Readings.
import { describe, expect, it } from 'vitest';
import { FULL, MASKS, T_JUNCTION, basePng, transitionsJob, type RuleSet } from './fixtures.ts';
import {
  AC, TIMEOUT, checkFailures, expectedNames, indexOf, namesNumber, namesPair, pixelAt, pixelChecks, rowProblems, rowsOf, run, same, show, tileImages,
} from './helpers.ts';
import { decodePng } from '../../467/helpers.ts';

const KIND = 'tiles.transitions';
const BASES = { floor: basePng('floor', 1951, 16, 16), wall: basePng('wall', 1952, 16, 16), water: basePng('water', 1953, 16, 16) };
const PAIRS: [string, string][] = [['floor', 'wall'], ['floor', 'water'], ['wall', 'water']];
const job = (rules: RuleSet) => transitionsJob(BASES, PAIRS, rules, 195);
const FIRST_SIX_EDGE = MASKS.edges_6.find((m) => m >= 16)!;

async function coverageFailures(rules: RuleSet, plant: 'rules_without_t_junction' | 'four_edges_only'): Promise<{ check: string; holds: string[] }> {
  const ran = await run(KIND, job(rules), plant);
  const found = await checkFailures(KIND, job(rules), ran);
  expect(Object.keys(found), `the planted ${plant} run fails tiles.coverage: ${show(found)}`).toContain('tiles.coverage');
  const holds = (await pixelChecks()).coverageHolds(indexOf(rowsOf(ran, `the planted ${plant} run`)), rules, PAIRS);
  return { check: found['tiles.coverage']!.join('\n'), holds };
}

describe(`${AC[3]} tiles.transitions and tiles.coverage`, () => {
  it(`${AC[3]} with corners_and_sides from floor, wall and water it makes the 47 masks for each of the three pairs, each cut from the pair's two bases, and tiles.coverage passes`, async () => {
    expect(MASKS.corners_and_sides.length, 'the canonical corner-and-side masks are 47').toBe(47);
    const ran = await run(KIND, job('corners_and_sides'));
    const rows = rowsOf(ran, 'the corners_and_sides run');
    expect(rows.map((r) => r.name), 'one tile per mask of each pair, pair order then mask order').toEqual(expectedNames(PAIRS, 'corners_and_sides'));
    expect(rowProblems(rows, 'corners_and_sides').slice(0, 10), 'each row names its pair, mask and terrain').toEqual([]);
    const tiles = tileImages(ran, rows, 'the corners_and_sides run');
    const bases = Object.fromEntries(Object.entries(BASES).map(([c, b]) => [c, decodePng(b)]));
    const off: string[] = [];
    for (const r of rows) {
      const [a, b] = [bases[r.pair[0]]!, bases[r.pair[1]]!];
      const t = tiles[r.name]!;
      if (t.width !== 16 || t.height !== 16) { off.push(`${r.name} is ${t.width} × ${t.height}`); continue; }
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const p = pixelAt(t, x, y);
        const ok = r.mask === 0 ? same(p, pixelAt(a, x, y)) : r.mask === FULL.corners_and_sides ? same(p, pixelAt(b, x, y)) : same(p, pixelAt(a, x, y)) || same(p, pixelAt(b, x, y));
        if (!ok && off.length < 10) off.push(`${r.name} (${x}, ${y}) is [${p.join(', ')}]`);
      }
    }
    expect(off, 'mask 0 is base a whole, mask 255 base b whole, and every other pixel is one of the two bases\' at that pixel').toEqual([]);
    expect(await checkFailures(KIND, job('corners_and_sides'), ran), "the job's output checks, tiles.coverage among them, pass").toEqual({});
    expect((await pixelChecks()).coverageHolds(indexOf(rows), 'corners_and_sides', PAIRS), 'coverageHolds passes the index of the 141 tiles').toEqual([]);
  }, TIMEOUT);

  it(`${AC[3]} with edges_6 it makes 64 tiles a pair, with their terrain and six edge labels, and tiles.coverage passes`, async () => {
    const ran = await run(KIND, job('edges_6'));
    const rows = rowsOf(ran, 'the edges_6 run');
    expect(rows.map((r) => r.name), '64 tiles a pair, pair order then mask order').toEqual(expectedNames(PAIRS, 'edges_6'));
    expect(rowProblems(rows, 'edges_6').slice(0, 10), 'each row names its pair, mask, terrain and edge labels').toEqual([]);
    tileImages(ran, rows, 'the edges_6 run');
    expect(await checkFailures(KIND, job('edges_6'), ran), "the job's output checks pass").toEqual({});
    expect((await pixelChecks()).coverageHolds(indexOf(rows), 'edges_6', PAIRS), 'coverageHolds passes the index of the 192 tiles').toEqual([]);
  }, TIMEOUT);

  it(`${AC[3]} planted rules_without_t_junction fails tiles.coverage, naming the pair floor.wall and the T-junction mask ${T_JUNCTION}`, async () => {
    const { check, holds } = await coverageFailures('corners_and_sides', 'rules_without_t_junction');
    expect(namesPair(check, PAIRS[0]!) && namesNumber(check, T_JUNCTION), `the output check names floor.wall and ${T_JUNCTION}: ${check}`).toBe(true);
    expect(holds.some((f) => f.startsWith('tiles.missing_mask') && namesPair(f, PAIRS[0]!) && namesNumber(f, T_JUNCTION)), `coverageHolds gives tiles.missing_mask naming floor.wall and ${T_JUNCTION}: ${show(holds)}`).toBe(true);
  }, TIMEOUT);

  it(`${AC[3]} planted four_edges_only fails tiles.coverage, naming the pair floor.wall and the first six-edge mask ${FIRST_SIX_EDGE}`, async () => {
    const { check, holds } = await coverageFailures('edges_6', 'four_edges_only');
    expect(namesPair(check, PAIRS[0]!) && namesNumber(check, FIRST_SIX_EDGE), `the output check names floor.wall and ${FIRST_SIX_EDGE}: ${check}`).toBe(true);
    expect(holds.some((f) => f.startsWith('tiles.missing_mask') && namesPair(f, PAIRS[0]!) && namesNumber(f, FIRST_SIX_EDGE)), `coverageHolds gives tiles.missing_mask naming floor.wall and ${FIRST_SIX_EDGE}: ${show(holds)}`).toBe(true);
  }, TIMEOUT);
});
