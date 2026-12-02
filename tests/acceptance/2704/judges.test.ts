import { describe, expect, it } from 'vitest';
import {
  AC, BOUND, ISSUE, MAIN_PATTERN, NO_SAMPLE_INDEX, PER_FRAME_BOUND, ROUNDS, ROW_BAND, ROW_PIXELS, SIDES, SLAB_BLOCK, SLAB_REACH, TILE, boundProblems, compare, darkestCorner, enlarge, enlargedProblems,
  notSmaller, occlusionPixels, outsideFrame, patchProblems, patches, project, roundProblems, slowerProblems, spread, stillGrainy, unjudged, unpassed,
  type Image, type Outcome, type Patch, type Read, type Seen, type Side, type Timed,
} from './helpers.ts';

const [row10, row20, slab] = patches() as [Patch, Patch, Patch];
const rows = [row10, row20];

function rightTargets(patch: Patch): Seen {
  const depth = new Map(patch.pixels.map((px) => [`${px.x},${px.y}`, project(patch.cam, px.at)![2]]));
  return { id: () => 'floor', depth: (x, y) => depth.get(`${x},${y}`) ?? NaN, light: () => 0.3 };
}
const read = (over: Partial<Read>): Read => ({ patch: row10.name, setting: '8 samples, half resolution', closed: row10.closed, bound: BOUND[8], n: 692, mean: row10.closed, sd: 0.02, ...over });

describe(`${AC[1]} the three patches and the judges of a per-pixel reading, on planted numbers`, () => {
  it(`${AC[1]} each row is one unbroken frame row at one distance, at least 256 pixels long in frame pixels and in occlusion pixels at half resolution, and the slab's patch is 64 × 64 occlusion pixels at half resolution and 128 × 128 at full`, () => {
    expect(patches().map((p) => p.name), 'the three patches').toEqual(['the row of floor pixels 10 cm from the wall', 'the row of floor pixels 20 cm from the wall', 'the patch of floor under the middle of the slab']);
    rows.forEach((row, k) => {
      const d = [0.1, 0.2][k]!;
      expect(row.pixels.length, `${row.name} is at least ${ROW_PIXELS} frame pixels long`).toBeGreaterThanOrEqual(ROW_PIXELS);
      expect(new Set(row.pixels.map((p) => p.y)).size, `${row.name} is one row of the frame`).toBe(1);
      expect(row.pixels.at(-1)!.x - row.pixels[0]!.x + 1, `${row.name} is unbroken`).toBe(row.pixels.length);
      const z = row.pixels.map((p) => p.at[2]);
      expect(Math.max(...z) - Math.min(...z), `${row.name}: the camera faces the wall square on, so every pixel of the row is one distance from it`).toBeLessThan(1e-9);
      expect(Math.abs(z[0]! - d), `${row.name}: the row's centre is within 0.5 cm of ${d * 100} cm`).toBeLessThanOrEqual(ROW_BAND);
      expect(Math.max(...row.pixels.map((p) => Math.abs(p.at[0]))), `${row.name} lies along 4 m of the wall`).toBeLessThanOrEqual(2);
      expect(occlusionPixels(row, 'half').columns, `${row.name} holds at least 256 occlusion pixels at half resolution`).toBeGreaterThanOrEqual(256);
      expect(occlusionPixels(row, 'full').columns, `${row.name} holds one occlusion pixel a frame pixel at full resolution`).toBe(row.pixels.length);
      expect(Math.abs(row.closed - ISSUE.wall[[1, 3][k]!]!), `${row.name}: the closed form at the row's own distance is #2516's ${ISSUE.wall[[1, 3][k]!]} within 0.005`).toBeLessThanOrEqual(0.005);
    });
    expect(slab.pixels.length, 'the slab\'s patch is 128 × 128 frame pixels').toBe(4 * TILE * TILE);
    expect(occlusionPixels(slab, 'half'), 'the slab\'s patch is 64 × 64 occlusion pixels at half resolution').toEqual({ columns: TILE, rows: TILE });
    expect(occlusionPixels(slab, 'full'), 'the slab\'s patch is 128 × 128 occlusion pixels at full resolution').toEqual({ columns: 2 * TILE, rows: 2 * TILE });
    expect([SLAB_BLOCK.x % 2, SLAB_BLOCK.y % 2], 'the block starts on an occlusion pixel\'s corner at half resolution').toEqual([0, 0]);
    expect(Math.max(...slab.pixels.map((p) => Math.abs(p.at[0]))), 'the slab\'s patch lies within 0.1 m of the slab\'s middle across').toBeLessThanOrEqual(SLAB_REACH.x);
    expect(Math.max(...slab.pixels.map((p) => Math.abs(p.at[2]))), 'the slab\'s patch lies within 0.5 m of the slab\'s middle along').toBeLessThanOrEqual(SLAB_REACH.z);
    const along = slab.pixels.map((p) => p.at[2]);
    expect(Math.abs(Math.max(...along) + Math.min(...along)) / 2, 'the slab\'s patch is centred under the slab\'s middle within 1 cm').toBeLessThanOrEqual(0.01);
    expect(slab.closed, 'the slab\'s closed form at 0.25 m').toBe(ISSUE.slab[0]);
  });

  it(`${AC[1]} every surface at or above the floor within the radius of a patch pixel lands inside the frame from the patch's camera`, () => {
    for (const p of patches()) {
      const o = outsideFrame(p);
      expect(o.of, `${p.name}: its neighbourhood has surface points`).toBeGreaterThan(1000);
      expect(o.count, `${p.name}: ${o.count} of ${o.of} surface points within the radius fall outside the frame: ${o.listed.join('; ')}`).toBe(0);
    }
  });

  it(`${AC[1]} the patch judge passes targets drawn from the stated camera and fails a planted wall pixel in the row, a camera other than the stated one, a floor with no ambient light and a patch cut short`, () => {
    for (const p of patches()) expect(patchProblems(p, rightTargets(p)), `${p.name}: targets from its own camera`).toEqual([]);
    const right = rightTargets(row10);
    const middle = row10.pixels[346]!;
    expect(patchProblems(row10, { ...right, id: (x, y) => (x === middle.x && y === middle.y ? 'wall' : 'floor') })[0], 'a wall pixel in the row').toContain('3 of 692 pixels are not floor');
    expect(patchProblems(row10, { ...right, depth: (x, y) => right.depth(x, y) * 1.02 })[0], 'a wall 2% farther than the stated camera puts it').toContain('692 of 692 pixels don\'t unproject from the depth target onto the floor the stated camera gives them');
    const under = rightTargets(slab);
    expect(patchProblems(slab, { ...under, depth: (x, y) => under.depth(x, y) * 1.01 })[0], 'a slab\'s floor 1% farther than the stated camera puts it').toContain(`${4 * TILE * TILE} of ${4 * TILE * TILE} pixels don't unproject from the depth target onto the floor the stated camera gives them`);
    expect(patchProblems(row10, { ...right, light: () => 0 })[0], 'no ambient light').toContain('692 of 692 pixels get no ambient light');
    expect(patchProblems({ ...row10, pixels: row10.pixels.slice(0, 400) }, right)[0], 'a row of 400 pixels').toContain('holds 400 pixels, under the 512');
    expect(patchProblems({ ...slab, pixels: slab.pixels.filter((p) => p.x < SLAB_BLOCK.x + SLAB_BLOCK.side - 1) }, under)[0], 'a patch a column short').toContain(`under the ${4 * TILE * TILE}`);
    expect(patchProblems({ ...row10, pixels: row10.pixels.filter((_, i) => i !== 300) }, right).join('\n'), 'a row with a gap').toContain('not one unbroken run');
  });

  it(`${AC[1]} the deviation is each pixel's, not a bin's mean: a planted patch whose mean sits on its closed form fails on its grain, naming the patch and its reading, and a frame that drew no occlusion fails on its mean`, () => {
    const s = spread([0.5, 0.7, 0.5, 0.7]);
    expect([s.n, s.mean, s.sd].map((v) => +v.toFixed(12)), 'the population standard deviation of a planted patch').toEqual([4, 0.6, 0.1]);
    expect(spread(new Float64Array(64).fill(0.25)).sd, 'a flat patch has no deviation').toBe(0);
    expect(boundProblems([read({ sd: 0.03 }), read({ setting: '16 samples, half resolution', bound: BOUND[16], sd: 0.02 })]), 'readings at their bounds pass').toEqual([]);
    const grainy = Float64Array.from({ length: 692 }, (_, i) => row10.closed + (i % 2 ? 0.07 : -0.07));
    const g = spread(grainy);
    expect(Math.abs(g.mean - row10.closed), 'the planted patch\'s mean is its closed form, so a bin\'s mean passes it').toBeLessThan(1e-9);
    expect(boundProblems([read(g)]), 'the per-pixel judge fails it, naming the patch and its reading').toEqual([`${row10.name}, 8 samples, half resolution: the standard deviation of the per-pixel readings is 0.0700, above 0.03`]);
    expect(boundProblems([read({ setting: '16 samples, full resolution', bound: BOUND[16], sd: 0.025 })])[0], '0.025 passes at 8 samples and fails at 16').toContain('is 0.0250, above 0.02');
    expect(boundProblems([read(spread(new Float64Array(692).fill(1)))])[0], 'a frame that drew no occlusion reads 1 everywhere with no deviation, and fails').toContain('the mean of the per-pixel readings is 1.0000, outside its closed form');
    expect(boundProblems([read({ n: 0, mean: NaN, sd: NaN })])[0], 'a patch with no pixel fails').toContain('no pixel was read');
    expect(boundProblems([read({ sd: NaN })])[0], 'a reading that is no number fails').toContain('is NaN, above 0.03');
  });
});

describe(`${AC[2]} the comparison with main's pattern, on planted numbers`, () => {
  it(`${AC[2]} the judge fails a planted patch that reads no smaller at 8 samples than main's pattern at 16, naming the patch and both readings, and passes a smaller one`, () => {
    expect(notSmaller([{ patch: slab.name, resolution: 'half', shipped: 0.019, planted: 0.039 }]), 'smaller passes').toEqual([]);
    expect(notSmaller([{ patch: slab.name, resolution: 'full', shipped: 0.043, planted: 0.039 }]), 'main\'s own pattern at 8 samples against itself at 16').toEqual([`${slab.name}, full resolution: at 8 samples the standard deviation of the per-pixel readings is 0.0430, not smaller than the 0.0390 main's pattern reads at 16 samples`]);
    expect(notSmaller([{ patch: slab.name, resolution: 'half', shipped: 0.039, planted: 0.039 }]).length, 'equal is not smaller').toBe(1);
    expect(notSmaller([{ patch: slab.name, resolution: 'half', shipped: 0.01, planted: NaN }]).length, 'a planted reading that is no number fails').toBe(1);
    expect([MAIN_PATTERN, NO_SAMPLE_INDEX], 'the two planted programs').toEqual(['ao_main_pattern', 'ao_no_sample_index']);
  });
});

describe(`${AC[3]} the frame of 16 sub-samples, on planted numbers`, () => {
  it(`${AC[3]} the 0.01 bound fails a planted frame that keeps one sample's grain, naming the patch, and the grain judge fails a planted frame whose grain was cleared`, () => {
    const frame = (sd: number): Read => read({ setting: '16 samples per frame', bound: PER_FRAME_BOUND, sd });
    expect(boundProblems([frame(0.003)]), 'directions that move with the sample index').toEqual([]);
    expect(boundProblems([frame(0.026)]), 'directions every sub-sample repeats').toEqual([`${row10.name}, 16 samples per frame: the standard deviation of the per-pixel readings is 0.0260, above 0.01`]);
    expect(stillGrainy([frame(0.026)]), 'a frame that repeats its directions keeps its grain').toEqual([]);
    expect(stillGrainy([frame(0.003)])[0], 'a frame whose directions moved').toContain('is 0.0030, not above 0.01');
    expect(stillGrainy([read({ mean: 1, sd: 0.5, bound: PER_FRAME_BOUND })])[0], 'a frame with no occlusion has no grain to keep').toContain('outside its closed form');
  });
});

describe(`${AC[4]} the judge of another suite's report, on planted reports`, () => {
  it(`${AC[4]} the report judge passes a report whose every test passed and fails a planted one with a failed test, a skipped one, a missing one, a missing tag and a file nobody asked for`, () => {
    const expected = [{ file: 'wall.test.ts', tests: 2 }, { file: 'ao.test.ts', tests: 1, tags: ['#418.4d39a1c0'] }];
    const ok = (file: string, title: string): Outcome => ({ file, title, status: 'passed', messages: [] });
    const clean = [ok('wall.test.ts', 'AC1 a'), ok('wall.test.ts', 'AC1 b'), ok('ao.test.ts', '#418.4d39a1c0 c')];
    expect(unpassed(clean, expected), 'every test passed').toEqual([]);
    expect(unpassed([{ ...clean[0]!, status: 'failed', messages: ['AssertionError: at 10 cm the reading is 0.700\n  at wall.test.ts'] }, clean[1]!, clean[2]!], expected), 'a failed test').toEqual(['wall.test.ts: failed: AC1 a: AssertionError: at 10 cm the reading is 0.700']);
    expect(unpassed([{ ...clean[0]!, status: 'skipped' }, clean[1]!, clean[2]!], expected), 'a skipped test').toEqual(['wall.test.ts: skipped: AC1 a']);
    expect(unpassed([clean[0]!, clean[2]!], expected), 'a missing test').toEqual(['wall.test.ts: the report holds 1 of its tests, not 2']);
    expect(unpassed([clean[0]!, clean[1]!, ok('ao.test.ts', 'another')], expected), 'a missing tag').toEqual(['ao.test.ts: the report holds no test of #418.4d39a1c0']);
    expect(unpassed([...clean, ok('other.test.ts', 'x')], expected), 'a file nobody asked for').toEqual(['other.test.ts: a file the run was not asked for reported x']);
    expect(unjudged(clean), 'a clean report is judged').toBeNull();
    expect(unjudged([{ ...clean[0]!, status: 'failed', messages: ['AssertionError: INCONCLUSIVE: off macOS; this is not a pass'] }]), 'only INCONCLUSIVE failures').toBe('INCONCLUSIVE');
    expect(unjudged([{ ...clean[0]!, status: 'failed', messages: ['AssertionError: BLOCKED: no GPU; this is not a pass'] }, { ...clean[1]!, status: 'failed', messages: ['INCONCLUSIVE: x'] }]), 'a BLOCKED one among them').toBe('BLOCKED');
    expect(unjudged([{ ...clean[0]!, status: 'failed', messages: ['INCONCLUSIVE: x'] }, { ...clean[1]!, status: 'failed', messages: ['AssertionError: expected 1 to be 2'] }]), 'a real failure among them is judged').toBeNull();
  });
});

describe(`${AC[5]} the judges of the timed rounds, on planted numbers`, () => {
  const SETTING = ['8 samples, half resolution', '16 samples, full resolution'];
  const run = (round: number, side: Side, order: number, p50: number): Timed => ({ round, side, order, calls: 'c0ffee', p50: Object.fromEntries(SETTING.map((s) => [s, p50])), frames: Object.fromEntries(SETTING.map((s) => [s, 30])) });
  const alternated = (change: number[], base: number[]): Timed[] => Array.from({ length: ROUNDS }, (_, i) => {
    const first: Side = i % 2 === 0 ? SIDES[0] : SIDES[1];
    const second: Side = i % 2 === 0 ? SIDES[1] : SIDES[0];
    const p = (side: Side): number => (side === 'change' ? change[i]! : base[i]!);
    return [run(i + 1, first, 2 * i + 1, p(first)), run(i + 1, second, 2 * i + 2, p(second))];
  }).flat();

  it(`${AC[5]} the round judge passes five rounds that alternate with the merge base and fails a planted run that timed every merge-base round after the change's, one with a round missing, one that never swaps who goes first, one given other calls and one that timed nothing`, () => {
    const good = alternated([0.7, 0.7, 0.7, 0.7, 0.7], [0.7, 0.7, 0.7, 0.7, 0.7]);
    expect(roundProblems(good, SETTING), 'five alternated rounds').toEqual([]);
    const after = [...Array.from({ length: ROUNDS }, (_, i) => run(i + 1, 'change', i + 1, 0.7)), ...Array.from({ length: ROUNDS }, (_, i) => run(i + 1, 'merge base', ROUNDS + i + 1, 0.7))];
    expect(roundProblems(after, SETTING)[0], 'every merge-base round timed after all of the change\'s').toBe('round 1: the merge base\'s run (place 6) and the change\'s (place 1) were not timed one after the other, so the rounds don\'t alternate');
    expect(roundProblems(good.filter((r) => !(r.round === 3 && r.side === 'merge base')), SETTING)[0], 'a round with no merge-base run').toBe('round 3 holds 0 run of the merge base and 1 of the change, not one of each');
    const fixed = Array.from({ length: ROUNDS }, (_, i) => [run(i + 1, 'merge base', 2 * i + 1, 0.7), run(i + 1, 'change', 2 * i + 2, 0.7)]).flat();
    expect(roundProblems(fixed, SETTING)[0], 'the merge base first in every round').toBe('round 2: the merge base went first, as in round 1, so the rounds don\'t swap which side goes first');
    expect(roundProblems(good.map((r) => (r.round === 2 && r.side === 'change' ? { ...r, calls: 'decade' } : r)), SETTING)[0], 'other calls for one side').toContain('round 2: the merge base and the change were not given the same calls');
    expect(roundProblems(good.map((r) => (r.round === 4 && r.side === 'change' ? { ...r, p50: {}, frames: {} } : r)), SETTING).join('\n'), 'a round that timed nothing').toContain('round 4, the change, 8 samples, half resolution: undefined frames were timed, under 30');
    expect(roundProblems(good.map((r) => (r.round === 5 && r.side === 'merge base' ? { ...r, p50: { ...r.p50, [SETTING[1]!]: 0 } } : r)), SETTING), 'a zero time').toEqual(['round 5, the merge base, 16 samples, full resolution: the occlusion pass\'s p50 is 0, no time']);
    expect(roundProblems([...good, run(6, 'change', 11, 0.7)], SETTING), 'a sixth round').toEqual(['1 timed runs belong to no round from 1 to 5']);
  });

  it(`${AC[5]} the comparison fails a planted setting whose median p50 is above the highest of the merge base's five rounds, naming the setting and both, and passes one at it or under it`, () => {
    const at = compare(alternated([0.70, 0.74, 0.72, 0.69, 0.80], [0.70, 0.71, 0.72, 0.69, 0.70]), SETTING);
    expect(at.map((c) => [c.median, c.highest, c.slower]), 'a median at the merge base\'s highest round').toEqual([[0.72, 0.72, false], [0.72, 0.72, false]]);
    expect(slowerProblems(at), 'passes').toEqual([]);
    const above = compare(alternated([0.70, 0.74, 0.73, 0.69, 0.80], [0.70, 0.71, 0.72, 0.69, 0.70]), SETTING);
    expect(slowerProblems(above)[0], 'a median above it fails').toBe('8 samples, half resolution: the occlusion pass\'s median p50 over the change\'s five rounds is 0.730 ms, above the highest of the merge base\'s five, 0.720 ms (the change 0.700, 0.740, 0.730, 0.690, 0.800; the merge base 0.700, 0.710, 0.720, 0.690, 0.700)');
    expect(slowerProblems(above).length, 'at each setting').toBe(2);
    expect(slowerProblems(compare(alternated([0.7, 0.7, NaN, 0.7, 0.7], [0.7, 0.7, 0.7, 0.7, 0.7]), SETTING)).length, 'a round with no number is not a pass').toBe(2);
  });
});

describe(`${AC[6]} the enlarged corner, on planted pictures`, () => {
  const picture = (width: number, height: number, at: (x: number, y: number) => number): Image => {
    const rgba = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) rgba.set([at(x, y), at(x, y), at(x, y), 255], (y * width + x) * 4);
    return { width, height, rgba };
  };
  it(`${AC[6]} the corner is where ao darkens the frame most, its enlargement is each of the renderer's pixels repeated 4 × 4, and the judge fails a planted corner enlarged twice, one shifted by a pixel and one smoothed`, () => {
    const off = picture(64, 48, () => 200);
    const on = picture(64, 48, (x, y) => (x >= 40 && x < 52 && y >= 20 && y < 30 ? 120 + ((x + y) % 2) * 20 : 200));
    const { corner, darker } = darkestCorner(on, off);
    expect(corner, 'the 16 × 12 window that holds the whole darkened block, the first such').toEqual({ x: 36, y: 18, width: 16, height: 12 });
    expect(darker, 'the pixels of it ao darkens').toBe(120);
    expect(darkestCorner(on, on).darker, 'a frame ao doesn\'t darken has no such corner').toBe(0);
    const shown = enlarge(on, corner);
    expect([shown.width, shown.height], 'four times the corner').toEqual([64, 48]);
    expect(enlargedProblems(on, corner, shown), 'the renderer\'s pixels repeated 4 × 4').toEqual([]);
    expect(enlargedProblems(on, corner, enlarge(on, corner, 2))[0], 'enlarged twice').toBe('the enlarged corner is 32 × 24, not 4 times its 16 × 12');
    expect(enlargedProblems(on, corner, enlarge(on, { ...corner, x: corner.x + 1 }))[0], 'shifted by a pixel').toContain('enlarged pixels are not the renderer\'s own pixel repeated 4 × 4');
    const smooth = { ...shown, rgba: shown.rgba.map((v, i) => (i % 4 === 3 ? v : Math.round((v + (shown.rgba[i + 4] ?? v)) / 2))) };
    expect(enlargedProblems(on, corner, smooth)[0], 'smoothed').toContain('enlarged pixels are not the renderer\'s own pixel repeated 4 × 4');
    expect(enlargedProblems(on, { x: 60, y: 40, width: 16, height: 12 }, shown)[0], 'a corner off the picture').toContain('is not inside the 64 × 48 picture');
  });
});
